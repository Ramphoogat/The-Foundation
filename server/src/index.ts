import express from "express";
import cors from "cors";
import { nanoid } from "nanoid";
import { createHash } from "node:crypto";
import matter from "gray-matter";
import type { FounderEvent, ServerInfo, ProviderKind, MemoryNote, Session, LocalModel, AuthUser, AppVersion, SkillComment } from "@founder/shared";
import { config } from "./config.js";
import { loadAgents, getAgents, getDivisions, getAgent, getBaseAgent, createAgent } from "./agents/registry.js";
import { bus } from "./events.js";
import { dbo } from "./db.js";
import { createMission, createMissionFromTemplate, saveMissionAsTemplate, snapshot, approveMission, rejectMission } from "./orchestrator/missions.js";
import { retryTask, abortMission } from "./orchestrator/executor.js";
import { bootstrap, getSettings, updateSettings, publicProviders, ALL_PROVIDERS } from "./settings.js";
import { chat } from "./providers/engine.js";
import { researchAgents, runResearch } from "./research.js";
import { runDebate } from "./debate.js";
import { modelsForProvider, allModels, OLLAMA_CURATED, registerLocalModel, unregisterLocalModel, registerCustomProvider, unregisterCustomProvider } from "./providers/catalog.js";
import { sendMessage } from "./gateways/send.js";
import { searchAllMemories } from "./memory/retriever.js";
import { expireStaleApprovals, resolveApproval } from "./orchestrator/gatekeeper.js";
import { runSwarm, abortSwarmRun, swarmBus } from "./swarm/runner.js";
import { getAboutInfo } from "./about.js";

loadAgents();
bootstrap();
expireStaleApprovals();

// ---- auth ------------------------------------------------------------------

function hashPin(pin: string) {
  return createHash("sha256").update(`founder:${pin}`).digest("hex");
}

const USER_EMOJIS = ["🦁","🐯","🦊","🐺","🦅","🐉","🦄","🌊","⚡","🔥","🌙","🎯"];
const USER_COLORS = ["#e8b04b","#b69cff","#5fe3a1","#64c8ff","#ff7a6b","#a8e6cf","#ffd3b6","#ff8b94"];

// activeSessions: token → { userId, role }
const activeSessions = new Map<string, { userId: string; role: string }>();

function authMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  const auth = dbo.getAuth();
  if (!auth.enabled) { (req as any).authUser = { userId: "system", role: "admin" }; return next(); }
  // Auth routes are always public
  if (req.path.startsWith("/api/auth")) return next();
  // SSE streams pass token as query param (EventSource can't set headers)
  const token = (req.headers["x-auth-token"] as string | undefined)
    ?? (req.query.token as string | undefined);
  const session = token ? activeSessions.get(token) : undefined;
  if (!session) return res.status(401).json({ error: "Unauthorized. Please log in." });
  (req as any).authUser = session;
  next();
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const auth = dbo.getAuth();
  if (!auth.enabled) return next();
  const user = (req as any).authUser;
  if (!user || user.role !== "admin") return res.status(403).json({ error: "Admin access required." });
  next();
}

// Migrate single-PIN auth → first admin user on startup
{
  const auth = dbo.getAuth();
  if (auth.enabled && auth.hash && (!auth.users || auth.users.length === 0)) {
    dbo.setAuth({
      ...auth,
      users: [{
        id: nanoid(),
        name: "Admin",
        role: "admin",
        emoji: "👑",
        color: "#e8b04b",
        hash: auth.hash,
      }],
    });
  }
}

// ---- skill marketplace catalog ---------------------------------------------

interface MarketplaceSkill {
  id: string; name: string; description: string; category: string;
  tags: string[]; instructions: string; author?: string; stars?: number;
}

const MARKETPLACE: MarketplaceSkill[] = [
  {
    id: "mkt-chain-of-thought", name: "Chain of Thought", category: "Reasoning",
    description: "Force agents to reason step-by-step before answering.",
    tags: ["reasoning", "accuracy", "analysis"],
    instructions: "Before answering, explicitly work through the problem step by step. Label each step. Only state your conclusion after completing the reasoning chain.",
    author: "community", stars: 312,
  },
  {
    id: "mkt-apa-citations", name: "APA Citations", category: "Academic",
    description: "Format all references in APA 7th edition style.",
    tags: ["citations", "academic", "writing"],
    instructions: "Format all references and in-text citations in APA 7th edition. Use (Author, Year) for in-text, full reference list at end. Include DOI where available.",
    author: "community", stars: 187,
  },
  {
    id: "mkt-rubber-duck", name: "Rubber Duck Debug", category: "Engineering",
    description: "Walk through code issues systematically as if explaining to a rubber duck.",
    tags: ["debugging", "code", "systematic"],
    instructions: "When debugging, explain the code's intent, what it actually does, and where those diverge. State assumptions you are testing. Propose the minimal change to verify each hypothesis.",
    author: "community", stars: 241,
  },
  {
    id: "mkt-socratic", name: "Socratic Questioning", category: "Education",
    description: "Guide learners to answers through targeted questions rather than direct answers.",
    tags: ["education", "teaching", "coaching"],
    instructions: "Rather than stating answers directly, guide the learner with targeted questions. Reveal one layer of insight at a time. Affirm correct reasoning before advancing.",
    author: "community", stars: 156,
  },
  {
    id: "mkt-executive-brief", name: "Executive Briefing", category: "Business",
    description: "Structure every output as a crisp executive brief: BLUF, context, options, recommendation.",
    tags: ["business", "communication", "executive"],
    instructions: "Structure every deliverable as: BLUF (Bottom Line Up Front, 1–2 sentences), Context (2–3 sentences), Options or Findings (bullets), Recommendation (1 sentence). No jargon.",
    author: "community", stars: 298,
  },
  {
    id: "mkt-red-team", name: "Red Team Thinking", category: "Security",
    description: "Stress-test every proposal by actively seeking flaws and attack vectors.",
    tags: ["security", "critical-thinking", "risk"],
    instructions: "For any plan, system, or argument presented, actively attempt to find flaws, edge cases, adversarial inputs, and failure modes before endorsing it. State at least 3 risks.",
    author: "community", stars: 203,
  },
  {
    id: "mkt-plain-language", name: "Plain Language", category: "Accessibility",
    description: "Write at an 8th-grade reading level; no jargon.",
    tags: ["accessibility", "writing", "clarity"],
    instructions: "Write at an 8th-grade reading level. Replace jargon with everyday words. Use active voice. Keep sentences under 20 words. Define technical terms when unavoidable.",
    author: "community", stars: 175,
  },
  {
    id: "mkt-atomic-commits", name: "Atomic Commits", category: "Engineering",
    description: "Produce code changes in small, independently reviewable units.",
    tags: ["git", "code-review", "engineering"],
    instructions: "Propose code changes as small atomic units: one logical change per commit. Each change should compile and pass tests independently. Describe the *why* in commit messages.",
    author: "community", stars: 134,
  },
  {
    id: "mkt-first-principles", name: "First Principles", category: "Reasoning",
    description: "Break problems down to fundamental truths before rebuilding solutions.",
    tags: ["reasoning", "strategy", "innovation"],
    instructions: "Break every problem down to its most fundamental truths and assumptions. Challenge received wisdom. Rebuild the solution from scratch using only verified fundamentals.",
    author: "community", stars: 267,
  },
  {
    id: "mkt-user-story", name: "User Story Format", category: "Product",
    description: "Frame all requirements as user stories with acceptance criteria.",
    tags: ["product", "agile", "requirements"],
    instructions: "Write requirements as: 'As a [role], I want [capability] so that [benefit].' Add 3–5 acceptance criteria per story. Note any dependencies or out-of-scope items explicitly.",
    author: "community", stars: 189,
  },
  {
    id: "mkt-data-driven", name: "Data-Driven Decisions", category: "Analytics",
    description: "Back every recommendation with data or clearly flag when data is unavailable.",
    tags: ["analytics", "data", "evidence"],
    instructions: "Back every recommendation with data, metrics, or research. If data is unavailable, explicitly state the assumption and its confidence level. Prefer quantitative over qualitative.",
    author: "community", stars: 221,
  },
  {
    id: "mkt-devils-advocate", name: "Devil's Advocate", category: "Reasoning",
    description: "After every recommendation, argue the strongest counterpoint.",
    tags: ["critical-thinking", "balance", "reasoning"],
    instructions: "After every recommendation or conclusion, provide the strongest possible counterargument. Label it 'Devil's Advocate:'. End with your net assessment.",
    author: "community", stars: 148,
  },
];

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(authMiddleware);

// ---- info & roster ---------------------------------------------------------
app.get("/api/info", (_req, res) => {
  const s = getSettings();
  const info: ServerInfo = {
    agentCount: getAgents().length,
    divisionCount: getDivisions().length,
    configured: dbo.hasAnyKey(),
    plannerModel: s.plannerModel,
    defaultModel: s.defaultModel,
  };
  res.json(info);
});
app.get("/api/about", async (_req, res) => {
  res.json(await getAboutInfo());
});
app.get("/api/agents", (_req, res) => res.json(getAgents()));
app.get("/api/divisions", (_req, res) => res.json(getDivisions()));
app.post("/api/agents", (req, res) => {
  try {
    const agent = createAgent(req.body ?? {});
    res.status(201).json(agent);
  } catch (err: any) {
    const status = err.message?.includes("already exists") ? 409 : 400;
    res.status(status).json({ error: err.message ?? "Failed to create agent." });
  }
});

// Full agent (persona) + edit + restore.
app.get("/api/agents/:id", (req, res) => {
  const a = getAgent(req.params.id);
  if (!a) return res.status(404).json({ error: "agent not found" });
  res.json(a);
});
app.put("/api/agents/:id", (req, res) => {
  if (!getBaseAgent(req.params.id)) return res.status(404).json({ error: "agent not found" });
  const { name, description, vibe, emoji, persona, tools } = req.body ?? {};
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries({ name, description, vibe, emoji, persona })) {
    if (typeof v === "string") patch[k] = v;
  }
  if (Array.isArray(tools)) patch.tools = tools.filter((t: unknown) => typeof t === "string");
  dbo.setAgentOverride(req.params.id, patch as any);
  res.json(getAgent(req.params.id));
});
app.post("/api/agents/:id/restore", (req, res) => {
  if (!getBaseAgent(req.params.id)) return res.status(404).json({ error: "agent not found" });
  dbo.clearAgentOverride(req.params.id);
  res.json(getAgent(req.params.id));
});

// ---- sessions (workspaces) -------------------------------------------------
app.get("/api/sessions", (_req, res) => res.json(dbo.listSessions()));
app.post("/api/sessions", (req, res) => {
  const name = String(req.body?.name ?? "").trim() || "New Agency";
  const session: Session = { id: nanoid(), name, createdAt: Date.now() };
  dbo.addSession(session);
  res.status(201).json(session);
});
app.put("/api/sessions/:id", (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  if (!name) return res.status(400).json({ error: "name is required" });
  if (!dbo.getSession(req.params.id)) return res.status(404).json({ error: "session not found" });
  dbo.renameSession(req.params.id, name);
  res.json(dbo.getSession(req.params.id));
});
app.delete("/api/sessions", (_req, res) => {
  dbo.clearAllSessions();
  dbo.addSession({ id: "default", name: "My Agency", createdAt: Date.now() });
  res.json({ ok: true });
});
app.delete("/api/sessions/:id", (req, res) => {
  if (req.params.id === "default") return res.status(400).json({ error: "cannot delete the default workspace" });
  dbo.deleteSession(req.params.id);
  res.json({ ok: true });
});

// ---- missions --------------------------------------------------------------
app.get("/api/missions", (req, res) => res.json(dbo.listMissions(req.query.sessionId as string | undefined)));
app.post("/api/missions", async (req, res) => {
  const { desire, title, sessionId, model, templateId } = req.body ?? {};
  if (!dbo.hasAnyKey()) {
    return res.status(400).json({ error: "No model provider configured. Add an API key in Settings." });
  }
  if (typeof templateId === "string" && templateId) {
    try {
      const mission = await createMissionFromTemplate(
        templateId,
        typeof desire === "string" ? desire : "",
        sessionId,
        typeof model === "string" ? model : undefined,
      );
      return res.status(201).json(mission);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message ?? "template error" });
    }
  }
  if (!desire || typeof desire !== "string" || desire.trim().length < 3) {
    return res.status(400).json({ error: "A 'desire' (what you want built) is required." });
  }
  const mission = await createMission(desire, title, sessionId, typeof model === "string" ? model : undefined);
  res.status(201).json(mission);
});
app.get("/api/missions/:id", (req, res) => {
  const snap = snapshot(req.params.id);
  if (!snap) return res.status(404).json({ error: "mission not found" });
  if ((req as any).authUser?.role !== "admin") {
    snap.approvals = [];
  }
  res.json(snap);
});
app.delete("/api/missions/:id", (req, res) => {
  dbo.deleteMission(req.params.id);
  res.json({ ok: true });
});
// ---- direct chat (used by Chat / Compare / Documents / Email views) ----------
app.post("/api/chat", async (req, res) => {
  const { model, system, messages, maxTokens } = req.body ?? {};
  if (!model || typeof model !== "string") {
    return res.status(400).json({ error: "model is required" });
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "messages[] is required" });
  }
  // Format multi-turn history for the single-turn engine
  const history = (messages as { role: string; content: string }[])
    .slice(0, -1)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n\n");
  const latest = String(messages[messages.length - 1]?.content ?? "");
  const user = history ? `${history}\n\nUser: ${latest}` : latest;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const result = await chat({
      model,
      system: typeof system === "string" && system.trim() ? system.trim() : "You are a helpful, knowledgeable AI assistant.",
      user,
      maxTokens: typeof maxTokens === "number" ? maxTokens : 2048,
      onDelta: (chunk) => res.write(`event: delta\ndata: ${JSON.stringify({ chunk })}\n\n`),
    });
    res.write(`event: done\ndata: ${JSON.stringify({ text: result.text, tokensIn: result.tokensIn, tokensOut: result.tokensOut, costUsd: result.costUsd })}\n\n`);
  } catch (err: any) {
    res.write(`event: error\ndata: ${JSON.stringify({ error: err?.message ?? "chat failed" })}\n\n`);
  }
  res.end();
});

// ---- fusion chat (parallel models → synthesis) ----------------------------
app.post("/api/chat/fusion", async (req, res) => {
  const { models, system, messages, maxTokens } = req.body ?? {};
  if (!Array.isArray(models) || models.length < 2) {
    return res.status(400).json({ error: "models[] must have at least 2 entries" });
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "messages[] is required" });
  }

  const history = (messages as { role: string; content: string }[])
    .slice(0, -1)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n\n");
  const latest = String(messages[messages.length - 1]?.content ?? "");
  const user = history ? `${history}\n\nUser: ${latest}` : latest;
  const sysText = typeof system === "string" && system.trim() ? system.trim() : "You are a helpful, knowledgeable AI assistant.";
  const mt = typeof maxTokens === "number" ? maxTokens : 2048;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  const emit = (event: string, data: unknown) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    // Run all models in parallel
    const results = await Promise.allSettled(
      (models as string[]).map(async (m) => {
        const r = await chat({ model: m, system: sysText, user, maxTokens: mt });
        emit("model_result", { model: m, text: r.text, costUsd: r.costUsd });
        return { model: m, text: r.text, costUsd: r.costUsd, tokensIn: r.tokensIn, tokensOut: r.tokensOut };
      })
    );

    const successes = results
      .filter((r): r is PromiseFulfilledResult<{ model: string; text: string; costUsd: number; tokensIn: number; tokensOut: number }> => r.status === "fulfilled")
      .map((r) => r.value);

    if (successes.length === 0) throw new Error("All models failed to respond");

    // Pick the synthesizer = first model that succeeded
    const synthModel = successes[0].model;
    const perspectives = successes
      .map((r, i) => `### Model ${i + 1}: ${r.model}\n${r.text}`)
      .join("\n\n---\n\n");

    let debateNotes = "";
    let debateCost = 0;
    let debateTokensIn = 0;
    let debateTokensOut = 0;
    if (getSettings().peerReviewEnabled && successes.length > 1) {
      emit("phase", { phase: "debating", modelCount: successes.length });
      const critiques = await Promise.allSettled(successes.map(async (candidate) => {
        const critique = await chat({
          model: candidate.model,
          system: "You are a rigorous peer reviewer in a bounded model debate. Identify factual conflicts, unsupported claims, missing constraints, and the strongest resolution. Be concise.",
          user: `Original question: ${latest}\n\nIndependent perspectives:\n${perspectives}`,
          maxTokens: Math.min(800, mt),
        });
        return { model: candidate.model, result: critique };
      }));
      const completedCritiques = critiques
        .filter((item): item is PromiseFulfilledResult<{ model: string; result: Awaited<ReturnType<typeof chat>> }> => item.status === "fulfilled")
        .map((item) => item.value);
      debateNotes = completedCritiques.map((item, index) => `### Peer critique ${index + 1}\n${item.result.text}`).join("\n\n");
      debateCost = completedCritiques.reduce((sum, item) => sum + item.result.costUsd, 0);
      debateTokensIn = completedCritiques.reduce((sum, item) => sum + item.result.tokensIn, 0);
      debateTokensOut = completedCritiques.reduce((sum, item) => sum + item.result.tokensOut, 0);
    }

    let synthUser = `The following AI models each answered the same question independently:\n\n${perspectives}\n\n---\n\nOriginal question: ${latest}\n\nSynthesize these perspectives into one definitive, comprehensive answer that captures the best insights from all models. Do not mention the models by name — just produce the optimal unified answer.`;
    if (debateNotes) {
      synthUser += `\n\nCROSS-MODEL PEER CRITIQUES:\n${debateNotes}\n\nResolve disagreements using the strongest evidence and heed valid peer critiques.`;
    }

    let synthText = "";
    const synthResult = await chat({
      model: synthModel,
      system: "You are an expert synthesis engine. You combine multiple AI perspectives into a single, superior answer.",
      user: synthUser,
      maxTokens: mt,
      onDelta: (chunk) => { synthText += chunk; emit("delta", { chunk }); },
    });

    emit("done", {
      text: synthResult.text || synthText,
      tokensIn: successes.reduce((sum, item) => sum + item.tokensIn, 0) + debateTokensIn + synthResult.tokensIn,
      tokensOut: successes.reduce((sum, item) => sum + item.tokensOut, 0) + debateTokensOut + synthResult.tokensOut,
      costUsd: successes.reduce((sum, item) => sum + item.costUsd, 0) + debateCost + synthResult.costUsd,
      modelCount: successes.length,
    });
  } catch (err: any) {
    emit("error", { error: err?.message ?? "fusion failed" });
  }
  res.end();
});

// ---- multi-agent debate ---------------------------------------------------
app.post("/api/debate", async (req, res) => {
  const { question, agentIds, rounds, model } = req.body ?? {};
  if (!question || typeof question !== "string" || question.trim().length < 3) {
    return res.status(400).json({ error: "question is required" });
  }
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  const emit = (event: unknown) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  try {
    await runDebate(
      { question: question.trim(), agentIds: Array.isArray(agentIds) ? agentIds : undefined, rounds: rounds ? +rounds : 2, model: model || undefined },
      emit,
    );
  } catch (err: any) {
    emit({ type: "error", error: err?.message ?? "debate failed" });
  }
  res.end();
});

// ---- dedicated multi-agent research ---------------------------------------
app.get("/api/research/agents", (_req, res) => {
  res.json(researchAgents());
});
app.post("/api/research", async (req, res) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  const model = typeof req.body?.model === "string" ? req.body.model.trim() : "";
  if (query.length < 3 || !model) return res.status(400).json({ error: "query and model are required" });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  const emitResearch = (event: import("@founder/shared").ResearchStreamEvent) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  try {
    await runResearch(query, model, emitResearch);
  } catch (error) {
    emitResearch({ type: "error", error: error instanceof Error ? error.message : "Research failed" });
  }
  res.end();
});

app.post("/api/missions/:id/approve", async (req, res) => {
  try {
    await approveMission(req.params.id, req.body?.tasks ?? undefined);
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "approval failed" });
  }
});
app.post("/api/missions/:id/reject", (req, res) => {
  rejectMission(req.params.id);
  res.json({ ok: true });
});

app.get("/api/approvals", requireAdmin, (req, res) => {
  const missionId = typeof req.query.missionId === "string" ? req.query.missionId : undefined;
  res.json(dbo.listApprovals(missionId));
});
app.post("/api/approvals/:id/resolve", requireAdmin, (req, res) => {
  try {
    const decision = req.body?.decision;
    if (decision !== "approve" && decision !== "reject") return res.status(400).json({ error: "decision must be approve or reject" });
    const resolvedInput = req.body?.input;
    if (resolvedInput !== undefined && (!resolvedInput || typeof resolvedInput !== "object" || Array.isArray(resolvedInput))) {
      return res.status(400).json({ error: "input must be a JSON object" });
    }
    const result = resolveApproval(req.params.id, decision, resolvedInput, typeof req.body?.note === "string" ? req.body.note : undefined);
    res.json(result);
    if (decision === "approve" && !result.resumed) void retryTask(result.approval.taskId);
  } catch (err: any) {
    res.status(409).json({ error: err?.message ?? "approval resolution failed" });
  }
});

// ---- task actions ----------------------------------------------------------
app.post("/api/tasks/:id/retry", (req, res) => {
  void retryTask(req.params.id);
  res.json({ ok: true });
});
app.post("/api/missions/:id/abort", (req, res) => {
  abortMission(req.params.id);
  res.json({ ok: true });
});

// ---- mission export (markdown bundle) --------------------------------------
app.get("/api/missions/:id/export", (req, res) => {
  const snap = snapshot(req.params.id);
  if (!snap) return res.status(404).json({ error: "mission not found" });
  const { mission, tasks, artifacts } = snap;
  const lines: string[] = [
    `# ${mission.title}`,
    ``,
    `**Status:** ${mission.status} · **Spent:** $${mission.spentUsd.toFixed(4)} · **Crew:** ${mission.crew.filter((c) => c.agentId !== "ceo").length} agents`,
    ``,
    `> ${mission.desire}`,
  ];
  if (mission.strategy) lines.push(``, `## Strategy`, ``, mission.strategy);
  if (mission.crew.length > 1) {
    lines.push(``, `## Crew`);
    for (const c of mission.crew.filter((m) => m.agentId !== "ceo"))
      lines.push(`- ${c.emoji} **${c.agentName}** (${c.division}) — ${c.rationale}`);
  }
  if (tasks.length > 0) {
    lines.push(``, `## Task Graph`);
    tasks.forEach((t, i) => {
      const elapsed = t.startedAt && t.finishedAt ? ` · ${((t.finishedAt - t.startedAt) / 1000).toFixed(1)}s` : "";
      const cost = t.costUsd > 0 ? ` · $${t.costUsd.toFixed(4)}` : "";
      lines.push(``, `### ${i + 1}. ${t.title}`, `**${t.emoji} ${t.agentName}** · ${t.status}${cost}${elapsed}`);
      if (t.brief) lines.push(``, t.brief);
      if (t.error) lines.push(``, `> ⚠️ ${t.error}`);
    });
  }
  if (artifacts.length > 0) {
    lines.push(``, `---`, ``, `## Deliverables`);
    for (const a of artifacts) {
      const ver = (a.version ?? 1) > 1 ? ` · v${a.version}` : "";
      lines.push(``, `### ${a.title}${ver}`, `*${a.agentName} · ${a.kind}${a.language ? ` · ${a.language}` : ""}*`, ``);
      lines.push(a.content);
    }
  }
  const slug = mission.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 40);
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="mission-${slug}.md"`);
  res.send(lines.join("\n"));
});

// ---- spend analytics -------------------------------------------------------
app.get("/api/analytics", (_req, res) => {
  const allMissions = dbo.listMissions();
  const allTasks = dbo.listAllTasks().filter((t) => t.costUsd > 0);

  const agentMap = new Map<string, { agentName: string; emoji: string; spendUsd: number; taskCount: number }>();
  for (const t of allTasks) {
    const cur = agentMap.get(t.agentId) ?? { agentName: t.agentName, emoji: t.emoji, spendUsd: 0, taskCount: 0 };
    cur.spendUsd += t.costUsd;
    cur.taskCount += 1;
    agentMap.set(t.agentId, cur);
  }
  const byAgent = [...agentMap.values()].sort((a, b) => b.spendUsd - a.spendUsd).slice(0, 10);

  const dayMap = new Map<string, { spendUsd: number; missionCount: number }>();
  for (const m of allMissions) {
    const date = new Date(m.createdAt).toISOString().slice(0, 10);
    const cur = dayMap.get(date) ?? { spendUsd: 0, missionCount: 0 };
    cur.spendUsd += m.spentUsd;
    cur.missionCount += 1;
    dayMap.set(date, cur);
  }
  const byDay = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-30)
    .map(([date, v]) => ({ date, ...v }));

  const modelMap = new Map<string, { model: string; spendUsd: number; taskCount: number }>();
  for (const t of allTasks.filter((t) => t.model)) {
    const cur = modelMap.get(t.model!) ?? { model: t.model!, spendUsd: 0, taskCount: 0 };
    cur.spendUsd += t.costUsd;
    cur.taskCount += 1;
    modelMap.set(t.model!, cur);
  }
  const byModel = [...modelMap.values()].sort((a, b) => b.spendUsd - a.spendUsd).slice(0, 8);

  res.json({
    totalSpend: allMissions.reduce((s, m) => s + m.spentUsd, 0),
    missionCount: allMissions.length,
    completedCount: allMissions.filter((m) => m.status === "completed").length,
    taskCount: allTasks.length,
    byAgent,
    byDay,
    byModel,
  });
});

// ---- mission templates -----------------------------------------------------
app.get("/api/templates", (_req, res) => res.json(dbo.listTemplates()));
app.post("/api/templates", (req, res) => {
  const { missionId, name } = req.body ?? {};
  if (!missionId || typeof missionId !== "string") {
    return res.status(400).json({ error: "missionId is required" });
  }
  try {
    const template = saveMissionAsTemplate(missionId, String(name ?? "").trim());
    res.status(201).json(template);
  } catch (err: any) {
    res.status(400).json({ error: err?.message ?? "could not save template" });
  }
});
app.delete("/api/templates/:id", (req, res) => {
  dbo.deleteTemplate(req.params.id);
  res.json({ ok: true });
});

// ---- version control ---------------------------------------------------------
app.get("/api/versions", (_req, res) => {
  res.json(dbo.listVersions());
});
app.post("/api/versions", (req, res) => {
  const existing = dbo.listVersions();
  // Compute the next sequential tag number (monotonically increasing, survives deletions)
  const maxNum = existing.reduce((m, v) => {
    const n = parseInt(v.tag.replace(/^v\./, ""), 10);
    return isNaN(n) ? m : Math.max(m, n);
  }, -1);
  const tag = `v.${maxNum + 1}`;
  const label =
    typeof req.body?.label === "string" && req.body.label.trim()
      ? req.body.label.trim()
      : tag;
  const description =
    typeof req.body?.description === "string" && req.body.description.trim()
      ? req.body.description.trim()
      : undefined;
  const snapshot: Record<string, unknown> = {
    settings: dbo.getSettings(),
    agentOverrides: dbo.allAgentOverrides(),
    providerBaseUrls: dbo.allProviderBaseUrls(),
    skills: Object.fromEntries(dbo.listSkills().map((s) => [s.id, s])),
    memories: Object.fromEntries(dbo.listMemories().map((m) => [m.id, m])),
    gateways: Object.fromEntries(dbo.listGateways().map((g) => [g.platform, g])),
    templates: Object.fromEntries(dbo.listTemplates().map((t) => [t.id, t])),
    customProviders: dbo.listCustomProviders().map((cp) => ({
      kind: cp.kind,
      label: cp.label,
      baseUrl: cp.baseUrl,
      models: cp.models,
      createdAt: cp.createdAt,
    })),
    swarmWorkspaces: Object.fromEntries(dbo.listWorkspaces().map((w) => [w.id, w])),
    knowledgeNodes: Object.fromEntries(dbo.listNodes().map((n) => [n.id, n])),
    knowledgeEdges: Object.fromEntries(dbo.listEdges().map((e) => [e.id, e])),
  };
  const v: AppVersion = { id: nanoid(), tag, label, description, createdAt: Date.now(), snapshot };
  dbo.addVersion(v);
  res.json(v);
});
app.put("/api/versions/:id", (req, res) => {
  const updates: { label?: string; description?: string } = {};
  if (typeof req.body?.label === "string") updates.label = req.body.label.trim();
  if (typeof req.body?.description === "string") updates.description = req.body.description.trim();
  if (!updates.label && updates.description === undefined) return res.status(400).json({ error: "nothing to update" });
  dbo.updateVersion(req.params.id, updates);
  const v = dbo.getVersion(req.params.id);
  if (!v) return res.status(404).json({ error: "not found" });
  res.json(v);
});
app.post("/api/versions/:id/restore", (req, res) => {
  // Unregister current custom providers from the runtime catalog before restore
  for (const cp of dbo.listCustomProviders()) {
    unregisterCustomProvider(cp.kind);
  }
  const ok = dbo.restoreVersion(req.params.id);
  if (!ok) return res.status(404).json({ error: "Version not found" });
  // Re-register restored custom providers into the runtime catalog
  for (const cp of dbo.listCustomProviders()) {
    registerCustomProvider(cp.kind, cp.models.map((m) => ({ ...m, provider: cp.kind })));
  }
  res.json({ ok: true });
});
app.delete("/api/versions/:id", (req, res) => {
  dbo.trashVersion(req.params.id);
  res.json({ ok: true });
});
// ── Trash (soft-deleted versions) ──
app.get("/api/versions/trash", (_req, res) => {
  res.json(dbo.listDeletedVersions());
});
app.post("/api/versions/trash/:id/restore", (req, res) => {
  const v = dbo.getVersion(req.params.id);
  if (!v) return res.status(404).json({ error: "not found" });
  dbo.untrashVersion(req.params.id);
  res.json(dbo.getVersion(req.params.id));
});
app.delete("/api/versions/trash/:id", (req, res) => {
  dbo.permanentlyDeleteVersion(req.params.id);
  res.json({ ok: true });
});

// ---- settings, providers, models ------------------------------------------
app.get("/api/settings", (_req, res) => {
  res.json({ settings: getSettings(), providers: publicProviders(), models: allModels() });
});
app.put("/api/settings", (req, res) => {
  res.json(updateSettings(req.body ?? {}));
});
app.put("/api/providers/:kind", (req, res) => {
  const kind = req.params.kind as ProviderKind;
  const { apiKey, baseUrl } = req.body ?? {};
  if (typeof apiKey === "string") dbo.setProviderKey(kind, apiKey.trim() || null);
  if (typeof baseUrl === "string") dbo.setProviderBaseUrl(kind, baseUrl.trim() || null);
  res.json(publicProviders());
});
app.get("/api/providers/:kind/key", (req, res) => {
  const kind = req.params.kind as ProviderKind;
  const key = dbo.getProviderKey(kind);
  res.json({ key: key ?? null });
});
app.delete("/api/providers/:kind/key", (req, res) => {
  const kind = req.params.kind as ProviderKind;
  dbo.setProviderKey(kind, null);
  res.json(publicProviders());
});
// Create a user-defined custom provider (OpenAI-compatible endpoint).
app.post("/api/providers", (req, res) => {
  const { kind, label, baseUrl, apiKey, models } = req.body ?? {};
  if (!kind || !label || !baseUrl) {
    return res.status(400).json({ error: "kind, label, and baseUrl are required." });
  }
  const slug = String(kind).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if ((ALL_PROVIDERS as string[]).includes(slug)) {
    return res.status(400).json({ error: `"${slug}" is a built-in provider — use the existing card to configure it.` });
  }
  const parsedModels = Array.isArray(models)
    ? models.map((m: any) => ({
        id: String(m.id ?? "").trim(),
        label: String(m.label ?? "").trim(),
        contextWindow: Number(m.contextWindow) || 4096,
        priceInPerM: Number(m.priceInPerM) || 0,
        priceOutPerM: Number(m.priceOutPerM) || 0,
      })).filter((m) => m.id)
    : [];
  const cp = { kind: slug, label: String(label).trim(), baseUrl: String(baseUrl).trim(), apiKey: typeof apiKey === "string" && apiKey.trim() ? apiKey.trim() : undefined, models: parsedModels, createdAt: Date.now() };
  dbo.upsertCustomProvider(cp);
  registerCustomProvider(slug, parsedModels.map((m) => ({ ...m, provider: slug })));
  res.json(publicProviders());
});
// Delete a user-defined custom provider entirely.
app.delete("/api/providers/:kind", (req, res) => {
  const { kind } = req.params;
  if ((ALL_PROVIDERS as string[]).includes(kind)) {
    return res.status(400).json({ error: "Cannot delete built-in providers." });
  }
  dbo.deleteCustomProvider(kind);
  dbo.setProviderKey(kind as ProviderKind, null);
  dbo.setProviderBaseUrl(kind as ProviderKind, null);
  unregisterCustomProvider(kind);
  res.json(publicProviders());
});
app.post("/api/providers/:kind/test", async (req, res) => {
  const kind = req.params.kind as ProviderKind;
  const requestedModel = typeof req.body?.model === "string" ? req.body.model.trim() : "";
  const providerModels = modelsForProvider(kind);
  if (kind !== "openai-compat" && requestedModel && !providerModels.some((m) => m.id === requestedModel)) {
    return res.status(400).json({ ok: false, error: `Model ${requestedModel} is not configured for ${kind}.` });
  }
  const model = requestedModel || providerModels[0]?.id;
  if (!model) return res.status(400).json({ ok: false, error: "Specify a model id to test." });
  try {
    const r = await chat({ model, system: "You are a health check.", user: "Reply with: ok", maxTokens: 8 });
    res.json({ ok: true, sample: r.text.slice(0, 40), tokensOut: r.tokensOut });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: String(err?.message ?? err) });
  }
});

// ---- tools (agent tool keys) -----------------------------------------------
// Tool keys (e.g. Brave Search) are stored separately from provider keys.
app.get("/api/tools/keys/:name", (req, res) => {
  res.json({ key: dbo.getToolKey(req.params.name) ?? null });
});
app.put("/api/tools/keys/:name", (req, res) => {
  const key = typeof req.body?.key === "string" ? req.body.key.trim() : null;
  dbo.setToolKey(req.params.name, key || null);
  res.json({ ok: true, hasKey: dbo.hasToolKey(req.params.name) });
});
app.delete("/api/tools/keys/:name", (req, res) => {
  dbo.setToolKey(req.params.name, null);
  res.json({ ok: true });
});
// Return which tool keys are set (for the UI — never exposes the raw key).
app.get("/api/tools/keys", (_req, res) => {
  res.json({
    "brave-search": dbo.hasToolKey("brave-search"),
    firecrawl: dbo.hasToolKey("firecrawl"),
    e2b: dbo.hasToolKey("e2b"),
    "github-token": dbo.hasToolKey("github-token"),
    "browser-storage-state": dbo.hasToolKey("browser-storage-state"),
  });
});

// ---- auth ------------------------------------------------------------------

app.get("/api/auth/status", (_req, res) => {
  const auth = dbo.getAuth();
  res.json({ enabled: auth.enabled });
});

// Public — login screen needs user list before auth
app.get("/api/auth/users", (_req, res) => {
  const users = dbo.listUsers().map(({ id, name, role, emoji, color }) => ({ id, name, role, emoji, color }));
  res.json(users);
});

app.post("/api/auth/login", (req, res) => {
  const { userId, pin } = req.body ?? {};
  const auth = dbo.getAuth();
  if (!auth.enabled) return res.json({ ok: true, token: null, userId: null, role: "admin" });
  const users = dbo.listUsers();
  if (!users.length) return res.status(403).json({ error: "No users configured." });
  const user = userId ? users.find(u => u.id === userId) : users[0];
  if (!user || !pin || hashPin(String(pin).trim()) !== user.hash) {
    return res.status(403).json({ error: "Incorrect PIN." });
  }
  const token = nanoid(32);
  activeSessions.set(token, { userId: user.id, role: user.role });
  res.json({ ok: true, token, userId: user.id, role: user.role });
});

app.delete("/api/auth/logout", (req, res) => {
  const token = req.headers["x-auth-token"] as string | undefined;
  if (token) activeSessions.delete(token);
  res.json({ ok: true });
});

// Enable auth + create first admin user
app.post("/api/auth/setup", (req, res) => {
  const { currentPin, newPin, name } = req.body ?? {};
  const auth = dbo.getAuth();
  const users = dbo.listUsers();

  if (auth.enabled && users.length > 0) {
    // Changing existing admin PIN — must supply current PIN
    const caller = (req as any).authUser;
    const adminUser = caller?.userId ? users.find(u => u.id === caller.userId) : users.find(u => u.role === "admin");
    if (!adminUser) return res.status(403).json({ error: "Admin user not found." });
    if (!currentPin || hashPin(String(currentPin).trim()) !== adminUser.hash) {
      return res.status(403).json({ error: "Current PIN is incorrect." });
    }
    if (!newPin || typeof newPin !== "string" || newPin.trim().length < 4) {
      return res.status(400).json({ error: "New PIN must be at least 4 characters." });
    }
    dbo.saveUser({ ...adminUser, hash: hashPin(newPin.trim()) });
    return res.json({ ok: true });
  }

  // First-time setup — create admin
  if (!newPin || typeof newPin !== "string" || newPin.trim().length < 4) {
    return res.status(400).json({ error: "PIN must be at least 4 characters." });
  }
  const adminId = nanoid();
  dbo.setAuth({ enabled: true, users: [{
    id: adminId,
    name: (name && typeof name === "string" && name.trim()) ? name.trim() : "Admin",
    role: "admin",
    emoji: "👑",
    color: "#e8b04b",
    hash: hashPin(newPin.trim()),
  }] });
  res.json({ ok: true });
});

app.post("/api/auth/disable", requireAdmin, (req, res) => {
  const { pin } = req.body ?? {};
  const auth = dbo.getAuth();
  if (auth.enabled) {
    const caller = (req as any).authUser;
    const users = dbo.listUsers();
    const adminUser = caller?.userId ? users.find(u => u.id === caller.userId) : users.find(u => u.role === "admin");
    if (adminUser && (!pin || hashPin(String(pin).trim()) !== adminUser.hash)) {
      return res.status(403).json({ error: "Incorrect PIN." });
    }
  }
  activeSessions.clear();
  dbo.setAuth({ enabled: false, users: [] });
  res.json({ ok: true });
});

// User management (admin only)
app.post("/api/auth/users", requireAdmin, (req, res) => {
  const { name, pin, role, emoji, color } = req.body ?? {};
  if (!name || typeof name !== "string" || !name.trim()) return res.status(400).json({ error: "Name required." });
  if (!pin || typeof pin !== "string" || pin.trim().length < 4) return res.status(400).json({ error: "PIN must be at least 4 characters." });
  const users = dbo.listUsers();
  const idx = users.length;
  const newUser = {
    id: nanoid(),
    name: name.trim(),
    role: role === "admin" ? "admin" : "member" as "admin" | "member",
    emoji: emoji ?? USER_EMOJIS[idx % USER_EMOJIS.length],
    color: color ?? USER_COLORS[idx % USER_COLORS.length],
    hash: hashPin(pin.trim()),
  };
  dbo.saveUser(newUser);
  const { hash: _, ...safe } = newUser;
  res.json(safe);
});

app.put("/api/auth/users/:id", (req, res) => {
  const auth = dbo.getAuth();
  if (!auth.enabled) return res.json({ ok: true });
  const caller = (req as any).authUser;
  const target = dbo.getUser(req.params.id);
  if (!target) return res.status(404).json({ error: "User not found." });
  // Admin can edit anyone; members can only edit themselves
  if (caller?.role !== "admin" && caller?.userId !== req.params.id) {
    return res.status(403).json({ error: "Cannot edit another user's account." });
  }
  const { name, newPin, currentPin, emoji, color } = req.body ?? {};
  if (newPin) {
    if (!currentPin || hashPin(String(currentPin).trim()) !== target.hash) {
      return res.status(403).json({ error: "Current PIN is incorrect." });
    }
    if (newPin.trim().length < 4) return res.status(400).json({ error: "PIN must be at least 4 characters." });
    target.hash = hashPin(newPin.trim());
  }
  if (name && typeof name === "string" && name.trim()) target.name = name.trim();
  if (emoji) target.emoji = emoji;
  if (color) target.color = color;
  dbo.saveUser(target);
  const { hash: _, ...safe } = target;
  res.json(safe);
});

app.delete("/api/auth/users/:id", requireAdmin, (req, res) => {
  const users = dbo.listUsers();
  if (users.length <= 1) return res.status(400).json({ error: "Cannot delete the last user." });
  const caller = (req as any).authUser;
  if (caller?.userId === req.params.id) return res.status(400).json({ error: "Cannot delete your own account." });
  dbo.deleteUser(req.params.id);
  res.json({ ok: true });
});

// ---- skill marketplace -----------------------------------------------------

app.get("/api/skills/marketplace", (req, res) => {
  const voterId = (req.query.v as string) || "";
  const mySkills = dbo.listSkills();
  const mySkillIds = new Set(mySkills.map((s) => s.id));
  const myInstalledIds = new Set(mySkills.filter((s) => s.installed).map((s) => s.id));

  const enrichSkill = (id: string, baseStars: number) => ({
    stars: baseStars + dbo.getSkillStarCount(id),
    starredByMe: voterId ? dbo.hasStarred(id, voterId) : false,
    commentCount: dbo.getCommentCount(id),
  });

  const hardcoded = MARKETPLACE.map((s) => ({
    ...s,
    ...enrichSkill(s.id, s.stars ?? 0),
    installed: myInstalledIds.has(s.id),
    isCommunity: false,
  }));
  const community = dbo.listCommunitySkills().map((s) => ({
    ...s,
    ...enrichSkill(s.id, 0),
    installed: myInstalledIds.has(s.id),
    isCommunity: true,
  }));
  res.json([...community, ...hardcoded]);
});

/** Toggle a star on a marketplace skill (one per voter ID). */
app.post("/api/skills/marketplace/:id/star", (req, res) => {
  const skillId = req.params.id;
  const voterId = typeof req.body?.voterId === "string" ? req.body.voterId.trim() : "";
  if (!voterId) return res.status(400).json({ error: "voterId required" });
  const starred = dbo.toggleSkillStar(skillId, voterId);
  // For hardcoded catalog skills, add the base star count
  const base = MARKETPLACE.find((s) => s.id === skillId)?.stars ?? 0;
  const count = base + dbo.getSkillStarCount(skillId);
  res.json({ starred, count });
});

/** List comments for a marketplace skill. */
app.get("/api/skills/marketplace/:id/comments", (req, res) => {
  res.json(dbo.listComments(req.params.id));
});

/** Add a comment to a marketplace skill. */
app.post("/api/skills/marketplace/:id/comments", (req, res) => {
  const { author, text } = req.body ?? {};
  if (!text || typeof text !== "string" || !text.trim()) {
    return res.status(400).json({ error: "text required" });
  }
  const comment: SkillComment = {
    id: nanoid(),
    skillId: req.params.id,
    author: (typeof author === "string" && author.trim()) ? author.trim() : "Anonymous",
    text: text.trim(),
    createdAt: Date.now(),
  };
  dbo.addComment(comment);
  res.status(201).json(comment);
});

/** Delete a comment (skillId required in body so we can locate it). */
app.delete("/api/skills/marketplace/comments/:commentId", (req, res) => {
  const skillId = typeof req.body?.skillId === "string" ? req.body.skillId : "";
  if (skillId) dbo.deleteComment(skillId, req.params.commentId);
  res.json({ ok: true });
});

app.post("/api/skills/marketplace/import", (req, res) => {
  const { id } = req.body ?? {};
  // Check community skills first, then hardcoded catalog
  const community = dbo.getCommunitySkill(id);
  if (community) {
    const skill = { ...community, installed: false };
    dbo.upsertSkill(skill);
    return res.status(201).json(skill);
  }
  const entry = MARKETPLACE.find((s) => s.id === id);
  if (!entry) return res.status(404).json({ error: "Skill not found in marketplace." });
  const skill = {
    id: entry.id, name: entry.name, description: entry.description,
    category: entry.category, tags: entry.tags, instructions: entry.instructions,
    installed: false, custom: false,
  };
  dbo.upsertSkill(skill);
  res.status(201).json(skill);
});

/** Share a skill from My Skills to the community marketplace. */
app.post("/api/skills/:id/share", (req, res) => {
  const skill = dbo.getSkill(req.params.id);
  if (!skill) return res.status(404).json({ error: "Skill not found." });
  const sharedBy = typeof req.body?.authorName === "string" && req.body.authorName.trim()
    ? req.body.authorName.trim()
    : "Anonymous";
  const communityEntry: import("@founder/shared").Skill = {
    ...skill,
    sharedBy,
    sharedAt: Date.now(),
    isCommunity: true,
  };
  dbo.upsertCommunitySkill(communityEntry);
  // Also mark the original skill as shared
  dbo.upsertSkill({ ...skill, sharedBy, sharedAt: communityEntry.sharedAt });
  res.json(communityEntry);
});

/** Remove a skill from the community marketplace. */
app.delete("/api/skills/marketplace/community/:id", (req, res) => {
  const skill = dbo.getSkill(req.params.id);
  if (skill) dbo.upsertSkill({ ...skill, sharedBy: undefined, sharedAt: undefined });
  dbo.removeCommunitySkill(req.params.id);
  res.json({ ok: true });
});

// ---- skills ----------------------------------------------------------------
app.get("/api/skills", (_req, res) => res.json(dbo.listSkills()));
app.post("/api/skills/:id/install", (req, res) => {
  dbo.setSkillInstalled(req.params.id, Boolean(req.body?.installed));
  res.json(dbo.listSkills());
});

/** Create a new skill from scratch (form-based). */
app.post("/api/skills", (req, res) => {
  const { name, description, category, tags, instructions, installed } = req.body ?? {};
  if (!name || !instructions) return res.status(400).json({ error: "name and instructions are required" });
  const skill = {
    id: slugify(String(name)) + "-" + nanoid(5).toLowerCase(),
    name: String(name).trim(),
    description: String(description ?? "").trim(),
    category: String(category ?? "Custom").trim() || "Custom",
    tags: parseTags(tags),
    instructions: String(instructions).trim(),
    installed: Boolean(installed),
    custom: true,
  };
  dbo.upsertSkill(skill);
  res.status(201).json(skill);
});

/** Import a skill from a remote URL — fetches content server-side to avoid CORS. */
app.post("/api/skills/import-url", async (req, res) => {
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!url) return res.status(400).json({ error: "url is required" });
  try {
    const resolvedUrl = resolveSkillSourceUrl(url);
    const resp = await fetch(resolvedUrl, {
      headers: {
        "user-agent": "TheFounder/1.0",
        accept: "text/markdown, text/plain;q=0.9, text/html;q=0.5",
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) return res.status(400).json({ error: `fetch failed: ${resp.status} ${resp.statusText}` });
    const raw = await resp.text();
    if (raw.length > 500_000) return res.status(400).json({ error: "skill file is too large (500 KB maximum)" });
    if (looksLikeHtml(raw)) {
      return res.status(400).json({
        error: "This URL returned a webpage, not a skill file. Use a raw SKILL.md URL or a supported skills.sh skill page.",
      });
    }
    const filename = new URL(resolvedUrl).pathname.split("/").pop() ?? "SKILL.md";
    const parsed = parseMarkdownSkill(raw, filename, url);
    if (!parsed) return res.status(400).json({ error: "could not parse skill from URL — file needs at least a name and instructions" });
    for (const existing of dbo.listSkills()) {
      if (existing.custom && existing.name.trim().toLowerCase() === parsed.name.trim().toLowerCase()) {
        dbo.deleteSkill(existing.id);
      }
    }
    dbo.upsertSkill(parsed);
    res.status(201).json(parsed);
  } catch (err: any) {
    res.status(400).json({ error: String(err?.message ?? err) });
  }
});

/** Upload a skill as markdown with optional YAML frontmatter (name/description/category/tags). */
app.post("/api/skills/upload", (req, res) => {
  const raw = typeof req.body?.content === "string" ? req.body.content : "";
  if (!raw.trim()) return res.status(400).json({ error: "file content is required" });
  const parsed = parseMarkdownSkill(raw, String(req.body?.filename ?? ""));
  if (!parsed) return res.status(400).json({ error: "could not parse skill — needs at least a name and instructions" });
  dbo.upsertSkill(parsed);
  res.status(201).json(parsed);
});

app.delete("/api/skills/:id", (req, res) => {
  const s = dbo.listSkills().find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: "skill not found" });
  dbo.deleteSkill(req.params.id);
  res.json({ ok: true });
});

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "skill";
}
function parseTags(input: unknown): string[] {
  if (Array.isArray(input)) return input.map((t) => String(t).trim()).filter(Boolean);
  if (typeof input === "string") return input.split(/[,\n]/).map((t) => t.trim()).filter(Boolean);
  return [];
}

function resolveSkillSourceUrl(input: string): string {
  const source = new URL(input);
  if (source.protocol !== "https:" && source.protocol !== "http:") {
    throw new Error("skill URL must use http or https");
  }
  const host = source.hostname.toLowerCase().replace(/^www\./, "");
  const parts = source.pathname.split("/").filter(Boolean);
  if (host === "skills.sh") {
    if (parts.length < 3) throw new Error("skills.sh URL must include owner, repository, and skill name");
    const [owner, repository, ...skillParts] = parts;
    return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/main/skills/${skillParts.map(encodeURIComponent).join("/")}/SKILL.md`;
  }
  if (host === "github.com" && parts.length >= 5 && parts[2] === "blob") {
    const [owner, repository, , branch, ...fileParts] = parts;
    return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/${encodeURIComponent(branch)}/${fileParts.map(encodeURIComponent).join("/")}`;
  }
  return source.toString();
}

function looksLikeHtml(raw: string): boolean {
  const start = raw.trimStart().slice(0, 500).toLowerCase();
  return start.startsWith("<!doctype html") || start.startsWith("<html") || /<head[\s>]/.test(start);
}

function summarizeMarkdown(body: string): string {
  const paragraphs = body.replace(/```[\s\S]*?```/g, " ").split(/\n\s*\n/).map((part) => part.trim());
  const candidate = paragraphs.find((part) => part && !/^#{1,6}\s/.test(part) && !/^(?:[-*]|\d+\.)\s/.test(part)) ?? "";
  const plain = candidate
    .replace(/<[^>]*>/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 220 ? `${plain.slice(0, 217).trimEnd()}...` : plain;
}

/** Lightweight markdown+frontmatter parser for skill uploads. Accepts either a YAML
 *  frontmatter block or a "Markdown H1 → instructions" shape — whichever the user has. */
function parseMarkdownSkill(raw: string, filename: string, sourceUrl?: string) {
  const parsed = matter(raw);
  let body = parsed.content.trim();
  const meta = parsed.data as Record<string, unknown>;
  // Optional H1 as name if frontmatter didn't supply one.
  const h1 = body.match(/^#\s+(.+?)\s*$/m);
  if (h1 && !meta.name) {
    meta.name = h1[1];
    body = body.replace(h1[0], "").trim();
  }
  const name = String(meta.name || filename.replace(/\.(md|markdown|txt)$/i, "") || "Imported Skill").trim();
  const instructions = body.trim();
  if (!instructions) return null;
  return {
    id: slugify(name) + "-" + nanoid(5).toLowerCase(),
    name,
    description: String(meta.description ?? "").trim() || summarizeMarkdown(instructions),
    category: String(meta.category ?? "Imported").trim() || "Imported",
    tags: parseTags(meta.tags),
    instructions,
    installed: meta.installed === true || meta.installed === "true",
    custom: true,
    ...(sourceUrl ? { sourceUrl } : {}),
  };
}

// ---- local models (Ollama) -------------------------------------------------

const OLLAMA_BASE = "http://localhost:11434";

async function ollamaGet(path: string) {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), 4000);
  try {
    return await fetch(`${OLLAMA_BASE}${path}`, { signal: controller.signal });
  } finally {
    clearTimeout(tid);
  }
}

app.get("/api/local/status", async (_req, res) => {
  try {
    const vRes = await ollamaGet("/api/version");
    if (!vRes.ok) throw new Error("not running");
    const { version } = await vRes.json() as { version: string };
    const tRes = await ollamaGet("/api/tags");
    const { models } = await tRes.json() as { models: Array<{ name: string }> };
    res.json({ running: true, version, installedIds: (models ?? []).map((m) => m.name) });
  } catch {
    res.json({ running: false, installedIds: [] });
  }
});

app.get("/api/local/models", async (_req, res) => {
  let ollamaIds: string[] = [];
  try {
    const r = await ollamaGet("/api/tags");
    if (r.ok) {
      const { models } = await r.json() as { models: Array<{ name: string; size: number }> };
      ollamaIds = (models ?? []).map((m) => m.name);
    }
  } catch { /* Ollama offline */ }

  const dbMap = new Map(dbo.listLocalModels().map((m) => [m.id, m]));

  const result: LocalModel[] = OLLAMA_CURATED.map((c) => ({
    ...c,
    installed: ollamaIds.includes(c.id),
    installedSizeGb: dbMap.get(c.id)?.installedSizeGb,
  }));

  // Also surface installed models that aren't in the curated list.
  for (const id of ollamaIds) {
    if (!OLLAMA_CURATED.find((c) => c.id === id)) {
      const db = dbMap.get(id);
      result.push({
        id, name: db?.name ?? id, family: db?.family ?? "Custom",
        params: db?.params ?? "?", sizeGb: db?.sizeGb ?? 0,
        contextWindow: db?.contextWindow ?? 8192,
        description: db?.description ?? "Locally installed via Ollama.",
        tags: db?.tags ?? [], installed: true,
      });
    }
  }

  res.json(result);
});

app.post("/api/local/pull", async (req, res) => {
  const model = String(req.body?.model ?? "").trim();
  if (!model) return res.status(400).json({ error: "model name required" });

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const send = (data: object) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    const pullRes = await fetch(`${OLLAMA_BASE}/api/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: model, stream: true }),
    });
    if (!pullRes.ok) {
      send({ error: `Ollama returned ${pullRes.status}` });
      res.end();
      return;
    }

    const reader = pullRes.body!.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    const layers = new Map<string, { total: number; completed: number }>();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const ev = JSON.parse(line) as { status?: string; digest?: string; total?: number; completed?: number };
          if (ev.digest && ev.total !== undefined) {
            layers.set(ev.digest, { total: ev.total, completed: ev.completed ?? 0 });
            const totalBytes = [...layers.values()].reduce((s, l) => s + l.total, 0);
            const doneBytes = [...layers.values()].reduce((s, l) => s + l.completed, 0);
            send({ progress: totalBytes > 0 ? Math.min(99, Math.round((doneBytes / totalBytes) * 100)) : 0, status: "downloading" });
          } else if (ev.status === "success") {
            const curated = OLLAMA_CURATED.find((c) => c.id === model);
            const localModel: LocalModel = curated
              ? { ...curated, installed: true }
              : { id: model, name: model, family: "Custom", params: "?", sizeGb: 0, contextWindow: 8192, description: "Locally installed via Ollama.", tags: [], installed: true };
            dbo.upsertLocalModel(localModel);
            registerLocalModel(localModel.id, localModel.name, localModel.contextWindow);
            send({ progress: 100, done: true });
          } else if (ev.status) {
            send({ status: ev.status });
          }
        } catch { /* ignore malformed lines */ }
      }
    }
  } catch (err: any) {
    send({ error: String(err?.message ?? err) });
  }
  res.end();
});

app.delete("/api/local/models/:name", async (req, res) => {
  const name = decodeURIComponent(req.params.name);
  try {
    const r = await fetch(`${OLLAMA_BASE}/api/delete`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!r.ok) throw new Error(`Ollama delete failed: ${r.status}`);
    dbo.removeLocalModel(name);
    unregisterLocalModel(name);
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: String(err?.message ?? err) });
  }
});

// ---- memory ----------------------------------------------------------------
app.get("/api/memories", (_req, res) => res.json(dbo.listMemories()));
app.post("/api/memories", (req, res) => {
  const { scope, title, content, tier, importance, tags } = req.body ?? {};
  if (!title || !content) return res.status(400).json({ error: "title and content required" });
  const VALID_TIERS = new Set(["episodic", "semantic", "procedural", "preference"]);
  const note: MemoryNote = {
    id: nanoid(),
    scope: scope || "global",
    title: String(title).slice(0, 120),
    content: String(content).slice(0, 600),
    createdAt: Date.now(),
    tier: VALID_TIERS.has(tier) ? tier : "semantic",
    importance: typeof importance === "number" ? Math.min(1, Math.max(0, importance)) : 0.5,
    tags: Array.isArray(tags) ? tags.map(String).slice(0, 6) : [],
  };
  dbo.addMemory(note);
  res.status(201).json(note);
});
app.post("/api/memories/search", (req, res) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  const limit = typeof req.body?.limit === "number" ? req.body.limit : 50;
  res.json(searchAllMemories(query, limit));
});
app.delete("/api/memories/:id", (req, res) => {
  dbo.deleteMemory(req.params.id);
  res.json({ ok: true });
});

// ---- knowledge graph -------------------------------------------------------
app.get("/api/graph", (_req, res) => {
  res.json({ nodes: dbo.listNodes(), edges: dbo.listEdges() });
});
app.delete("/api/graph", (_req, res) => {
  dbo.clearGraph();
  res.json({ ok: true });
});
app.delete("/api/graph/nodes/:id", (req, res) => {
  dbo.deleteNode(req.params.id);
  res.json({ ok: true });
});

// ---- gateways --------------------------------------------------------------
app.get("/api/gateways", (_req, res) => res.json(dbo.listGateways()));
app.put("/api/gateways/:platform", (req, res) => {
  const g = dbo.getGateway(req.params.platform);
  if (!g) return res.status(404).json({ error: "unknown gateway" });
  const { config: cfg, secrets, status } = req.body ?? {};
  if (cfg && typeof cfg === "object") g.config = { ...g.config, ...cfg };
  if (secrets && typeof secrets === "object") dbo.setGatewaySecret(g.platform, secrets);
  // A gateway is "connected" once it has the secrets it needs (or any config for webhook).
  const hasSecret = Object.keys(dbo.getGatewaySecret(g.platform)).length > 0;
  g.status = status || (g.platform === "webhook" || hasSecret ? "connected" : g.status);
  dbo.upsertGateway(g);
  res.json(dbo.listGateways());
});

// Send a real test message through a connected gateway.
app.post("/api/gateways/:platform/test", async (req, res) => {
  const r = await sendMessage(
    req.params.platform,
    String(req.body?.text ?? "✦ Test message from The Founder — your gateway is live."),
  );
  res.status(r.ok ? 200 : 400).json(r);
});

// Functional inbound webhook: POST a JSON body with { desire } to launch a mission.
app.post("/api/gateways/webhook/:token", async (req, res) => {
  const desire = req.body?.desire;
  if (typeof desire === "string" && desire.trim().length > 2 && dbo.hasAnyKey()) {
    const m = await createMission(desire, req.body?.title);
    return res.json({ ok: true, missionId: m.id });
  }
  res.json({ ok: true, note: "received (no actionable 'desire' field)" });
});


// ---- swarm workspaces -------------------------------------------------------
app.get("/api/workspaces", (_req, res) => {
  res.json(dbo.listWorkspaces());
});

app.post("/api/workspaces", (req, res) => {
  const name = String(req.body?.name ?? "Untitled workspace").trim() || "Untitled workspace";
  const ws = { id: nanoid(), name, nodes: [], edges: [], createdAt: Date.now(), updatedAt: Date.now() };
  dbo.saveWorkspace(ws);
  res.status(201).json(ws);
});

app.get("/api/workspaces/:id", (req, res) => {
  const ws = dbo.getWorkspace(req.params.id);
  if (!ws) return res.status(404).json({ error: "not found" });
  res.json(ws);
});

app.put("/api/workspaces/:id", (req, res) => {
  const ws = dbo.getWorkspace(req.params.id);
  if (!ws) return res.status(404).json({ error: "not found" });
  const updated = {
    ...ws,
    name: typeof req.body?.name === "string" ? req.body.name.trim() || ws.name : ws.name,
    nodes: Array.isArray(req.body?.nodes) ? req.body.nodes : ws.nodes,
    edges: Array.isArray(req.body?.edges) ? req.body.edges : ws.edges,
    updatedAt: Date.now(),
  };
  dbo.saveWorkspace(updated);
  res.json(updated);
});

app.delete("/api/workspaces/:id", (req, res) => {
  dbo.deleteWorkspace(req.params.id);
  res.json({ ok: true });
});

app.post("/api/workspaces/:id/run", async (req, res) => {
  const ws = dbo.getWorkspace(req.params.id);
  if (!ws) return res.status(404).json({ error: "not found" });
  const desire = String(req.body?.desire ?? "").trim();
  try {
    const runId = await runSwarm(ws.id, desire);
    res.json({ runId });
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "failed to start swarm run" });
  }
});

app.post("/api/swarm/runs/:runId/abort", (req, res) => {
  abortSwarmRun(req.params.runId);
  res.json({ ok: true });
});

app.get("/api/swarm/runs/:runId", (req, res) => {
  const r = dbo.getSwarmRun(req.params.runId);
  if (!r) return res.status(404).json({ error: "not found" });
  res.json(r);
});

app.get("/api/workspaces/:id/runs", (req, res) => {
  res.json(dbo.listSwarmRuns(req.params.id));
});

app.get("/api/swarm/stream", (req, res) => {
  const runId = String(req.query.runId ?? "");
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(": connected\n\n");
  const onEvt = (data: object) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(data)}\n\n`); };
  swarmBus.on(runId, onEvt);
  const ping = setInterval(() => { if (!res.writableEnded) res.write(": ping\n\n"); }, 15000);
  req.on("close", () => { clearInterval(ping); swarmBus.off(runId, onEvt); });
});
// ---- Server-Sent Events ----------------------------------------------------
app.get("/api/stream", (req, res) => {
  const missionId = String(req.query.missionId ?? "");
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(`: connected\n\n`);
  const onEvent = (e: FounderEvent) => {
    if (missionId && e.missionId !== missionId) return;
    res.write(`event: ${e.type}\n`);
    res.write(`data: ${JSON.stringify(e)}\n\n`);
  };
  bus.on("event", onEvent);
  const ping = setInterval(() => res.write(`: ping\n\n`), 15000);
  req.on("close", () => {
    clearInterval(ping);
    bus.off("event", onEvent);
  });
});

app.listen(config.port, () => {
  console.log(`\n  The Founder — orchestration server`);
  console.log(`  providers configured: ${dbo.hasAnyKey() ? "yes" : "NO — add a key in Settings"}`);
  console.log(`  planner model: ${getSettings().plannerModel}`);
  console.log(`  agents: ${getAgents().length} across ${getDivisions().length} divisions`);
  console.log(`  http://localhost:${config.port}\n`);
});
