import { nanoid } from "nanoid";
import type { Artifact, ArtifactKind, Task, CrewMember } from "@founder/shared";
import { dbo } from "../db.js";
import { emit } from "../events.js";
import { getAgent, getAgents } from "../agents/registry.js";
import { chat, type ChatResult } from "../providers/engine.js";
import { modelForAgent, getSettings } from "../settings.js";
import { modelInfo } from "../providers/catalog.js";
import { broadcast } from "../gateways/send.js";
import { type ToolDef, getAgentTools, executeTool } from "../tools/index.js";
import { extractMissionMemories } from "../memory/extractor.js";
import { getMemoryAdapter } from "../memory/adapter.js";
import { buildGraphContext } from "../memory/graph.js";
import { cancelMissionApprovals, gateToolCall, requiresApproval } from "./gatekeeper.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Missions that have been aborted by the founder. Checked between tasks so the
// currently-running LLM call finishes cleanly before the loop exits.
const abortedMissions = new Set<string>();

export function abortMission(missionId: string): void {
  const mission = dbo.getMission(missionId);
  if (!mission || !["running", "waiting_for_approval"].includes(mission.status)) return;
  abortedMissions.add(missionId);
  dbo.updateMission(missionId, { status: "aborted", finishedAt: Date.now() });
  cancelMissionApprovals(missionId);
  emit(missionId, "mission.status", {
    agentName: "CEO", emoji: "🧑‍💼",
    data: { status: "aborted" },
    message: "🧑‍💼 CEO: mission aborted by founder. Current task will finish; no new tasks will start.",
  });
}

// Walks the task graph in TOPOLOGICAL ORDER, one agent at a time, so the founder can watch
// the crew work in harmony — each agent picks up where the last left off, with a visible
// hand-off. Every agent runs on its assigned model (Settings), with installed skills and
// scoped memory injected. Budget is checked before each task.

export async function runMission(missionId: string, modelOverride?: string): Promise<void> {
  const mission = dbo.getMission(missionId);
  if (!mission) return;

  dbo.updateMission(missionId, { status: "running" });
  emit(missionId, "mission.status", { data: { status: "running" }, message: "Mission underway." });

  const tasks = dbo.listTasks(missionId);
  const order = topoSort(tasks);
  const done = new Set<string>();
  const handoff = getSettings().handoffDelayMs;
  let lastAgent: string | null = null;
  let anyFailed = false;

  // Promote freshly-triaged tasks into the ready/todo columns.
  for (const t of tasks) {
    dbo.updateTask(t.id, { status: t.dependsOn.length === 0 ? "ready" : "todo" });
    emit(missionId, "task.status", { data: { taskId: t.id } });
  }

  for (const task of order) {
    if (abortedMissions.has(missionId)) { abortedMissions.delete(missionId); return; }

    const current = dbo.getMission(missionId)!;
    if (current.spentUsd >= current.budgetUsd) {
      dbo.updateMission(missionId, { status: "blocked" });
      emit(missionId, "mission.status", {
        data: { status: "blocked" },
        message: `Budget cap of $${current.budgetUsd.toFixed(2)} reached — mission paused.`,
      });
      return;
    }

    // Blocked by a failed dependency?
    if (!task.dependsOn.every((d) => done.has(d))) {
      dbo.updateTask(task.id, { status: "blocked" });
      emit(missionId, "task.status", {
        data: { taskId: task.id, status: "blocked" },
        message: `⛔ ${task.agentName}'s task is blocked by an upstream failure.`,
      });
      anyFailed = true;
      continue;
    }

    // Hand-off beat: the CEO routes work from one agent to the next so the founder sees the
    // baton pass instead of all agents firing in silence.
    if (lastAgent && lastAgent !== task.agentName) {
      emit(missionId, "task.thinking", {
        agentName: task.agentName,
        emoji: task.emoji,
        message: `🧑‍💼 CEO → ${task.emoji} ${task.agentName}: take it from ${lastAgent}.`,
        data: { taskId: task.id },
      });
      if (handoff > 0) await sleep(handoff);
    } else if (!lastAgent) {
      emit(missionId, "task.thinking", {
        agentName: task.agentName,
        emoji: task.emoji,
        message: `🧑‍💼 CEO → ${task.emoji} ${task.agentName}: kick us off — ${task.title}.`,
        data: { taskId: task.id },
      });
      if (handoff > 0) await sleep(handoff);
    }

    const ok = await runTask(missionId, task, modelOverride);
    if (ok) done.add(task.id);
    else anyFailed = true;
    lastAgent = task.agentName;
  }

  if (abortedMissions.has(missionId)) { abortedMissions.delete(missionId); return; }

  const failedTasks = dbo.listTasks(missionId).filter((t) => t.status === "failed");
  const firstError = failedTasks[0]?.error;
  dbo.updateMission(missionId, {
    status: anyFailed ? "failed" : "completed",
    finishedAt: Date.now(),
    ...(anyFailed && firstError ? { error: firstError } : {}),
  });
  emit(missionId, "mission.status", {
    agentName: "CEO",
    emoji: "🧑‍💼",
    data: { status: anyFailed ? "failed" : "completed" },
    message: anyFailed
      ? "🧑‍💼 CEO: mission ended with failures."
      : "🧑‍💼 CEO: mission complete — all deliverables shipped. 🎉",
  });

  // Best-effort notify connected gateways.
  if (!anyFailed) {
    void broadcast(`✦ The Founder — mission complete: "${mission.title}". ${dbo.listArtifacts(missionId).length} deliverables shipped.`);
  }

  // Fire-and-forget: extract durable memories from completed/failed mission artifacts.
  void extractMissionMemories(missionId);
}

// ---- Agent-to-agent consulting ---------------------------------------------

function makeConsultTool(crew: CrewMember[]): ToolDef {
  const roster = crew
    .map((m) => `- ${m.agentName} (${m.division}): ${m.rationale}`)
    .join("\n");
  return {
    name: "consult_agent",
    description:
      `Ask a focused question to one of your crew members mid-task. Use this when you need specific expertise from a teammate to complete your work better.\n\nAvailable crew:\n${roster}`,
    input_schema: {
      type: "object",
      properties: {
        agent_name: {
          type: "string",
          description: "Exact name of the crew member to consult (e.g. \"Product Manager\")",
        },
        question: {
          type: "string",
          description: "A specific, focused question — they will answer in the context of this mission.",
        },
      },
      required: ["agent_name", "question"],
    },
  };
}

async function consultAgent(
  missionId: string,
  callerTask: Task,
  input: Record<string, unknown>,
): Promise<string> {
  const mission = dbo.getMission(missionId);
  if (!mission) return "Consultation failed: mission not found.";

  const targetName = String(input.agent_name ?? "");
  const question = String(input.question ?? "");

  const member = mission.crew.find((m) => m.agentName === targetName);
  if (!member) {
    const names = mission.crew.map((m) => m.agentName).join(", ");
    return `No crew member named "${targetName}". Available: ${names}`;
  }

  const targetAgent = getAgent(member.agentId);
  if (!targetAgent) return `Agent "${targetName}" not found in registry.`;

  const model = modelForAgent(member.agentId, getAgent(member.agentId)?.division);
  const system =
    `${targetAgent.persona}\n\n---\n` +
    `You are being consulted mid-mission by a colleague. Give a concise, expert answer. Be direct and practical — your colleague will incorporate your advice into their deliverable.`;
  const user =
    `MISSION: ${mission.desire}\n\nQUESTION FROM ${callerTask.agentName.toUpperCase()}:\n${question}`;

  try {
    const res = await chat({ model, system, user, maxTokens: 1200 });
    emit(missionId, "task.thinking", {
      agentName: targetAgent.name,
      emoji: targetAgent.emoji,
      data: { taskId: callerTask.id },
      message: `${targetAgent.emoji} ${targetAgent.name} → ${callerTask.emoji} ${callerTask.agentName}: answered`,
    });
    return `[${targetAgent.name} responds]\n\n${res.text}`;
  } catch (err: any) {
    return `Consultation failed: ${err?.message ?? String(err)}`;
  }
}

/** Kahn's algorithm; preserves declared order as a tiebreaker. */
function topoSort(tasks: Task[]): Task[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const indeg = new Map(tasks.map((t) => [t.id, t.dependsOn.filter((d) => byId.has(d)).length]));
  const out: Task[] = [];
  const queue = tasks.filter((t) => (indeg.get(t.id) ?? 0) === 0).sort((a, b) => a.order - b.order);
  const seen = new Set<string>();
  while (queue.length) {
    const t = queue.shift()!;
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
    for (const other of tasks) {
      if (other.dependsOn.includes(t.id)) {
        indeg.set(other.id, (indeg.get(other.id) ?? 1) - 1);
        if ((indeg.get(other.id) ?? 0) <= 0 && !seen.has(other.id)) queue.push(other);
      }
    }
    queue.sort((a, b) => a.order - b.order);
  }
  // Append any leftovers (cycles) so nothing is silently dropped.
  for (const t of tasks) if (!seen.has(t.id)) out.push(t);
  return out;
}

async function runTask(missionId: string, task: Task, modelOverride?: string): Promise<boolean> {
  const agent = getAgent(task.agentId);
  if (!agent) {
    dbo.updateTask(task.id, { status: "failed", error: "agent not found" });
    return false;
  }

  const model = modelOverride ?? modelForAgent(task.agentId, agent.division);
  dbo.updateTask(task.id, { status: "running", startedAt: Date.now(), model });
  emit(missionId, "task.status", {
    agentName: agent.name,
    emoji: agent.emoji,
    data: { taskId: task.id, status: "running", model },
    message: `${agent.emoji} ${agent.name} started: ${task.title} · ${modelInfo(model)?.label ?? model}`,
  });

  const mission = dbo.getMission(missionId)!;
  const skills = dbo.installedSkills();

  // Retrieve only the memories most relevant to this specific task (not all memories).
  // Query = mission desire + task title + brief for maximum relevance signal.
  const memoryQuery = `${mission.desire} ${task.title} ${task.brief}`;
  const settings = getSettings();
  const adapter = getMemoryAdapter(settings);
  const memories = await adapter.retrieve(memoryQuery, task.agentId, 8);
  const graphCtx = buildGraphContext(memoryQuery);

  let system = `${agent.persona}\n\n---\nYou are operating inside an AI agency. Stay in character. Produce a focused, ready-to-use deliverable for the task. Use markdown; put any code in fenced blocks with a language tag.`;
  if (skills.length) {
    system += `\n\nINSTALLED SKILLS (apply where relevant):\n${skills
      .map((s) => `- ${s.name}: ${s.instructions}`)
      .join("\n")}`;
  }
  if (memories.length) {
    system += `\n\nAGENCY MEMORY (most relevant to this task):\n${memories
      .map((m) => `- [${m.tier ?? "memory"}] ${m.title}: ${m.content}`)
      .join("\n")}`;
  }
  if (graphCtx) {
    system += `\n\nKNOWLEDGE GRAPH (entity relationships from prior missions):\n${graphCtx}`;
  }

  const context = buildContext(missionId, task);
  const user = `MISSION (the founder's desire):\n${mission.desire}\n\nYOUR TASK: ${task.title}\n${task.brief}\n${context}`;
  const agentTools = getAgentTools(agent, getSettings());
  const consultTool = mission.crew.length > 1 ? makeConsultTool(mission.crew) : null;
  const allTools = consultTool ? [...agentTools, consultTool] : agentTools;

  try {
    const res = await chat({
      model,
      system,
      user,
      maxTokens: 2600,
      tools: allTools.length > 0 ? allTools : undefined,
      executeToolFn: async (name, input) => {
        if (name === "consult_agent") return consultAgent(missionId, task, input);
        const decision = await gateToolCall(task, name, input);
        if (!decision.approved) return `WAIT_FOR_APPROVAL result: ${decision.message}`;
        return executeTool(name, decision.input, { missionId });
      },
      onDelta: (chunk) =>
        emit(missionId, "task.delta", {
          agentName: agent.name,
          emoji: agent.emoji,
          data: { taskId: task.id, chunk },
        }),
      onToolCall: (name, input) => {
        const label =
          name === "web_search"    ? `🔍 Searching: "${input.query}"` :
          name === "web_fetch"     ? `🌐 Fetching: ${input.url}` :
          name === "code_exec"     ? `⚙️ Running code` :
          name === "sandbox_exec"  ? `Running in secure sandbox` :
          name === "git_lifecycle" ? `Git: ${input.action}` :
          name === "browser_control" ? `Browser: ${input.action}` :
          name === "desktop_control" ? `Desktop: ${input.action}` :
          name === "gateway_send" ? `Gateway: ${input.platform}` :
          name === "read_file"     ? `📄 Reading: ${input.filename}` :
          name === "write_file"    ? `💾 Writing: ${input.filename}` :
          name === "http_request"  ? `🌐 ${input.method ?? "GET"} ${input.url}` :
          name === "consult_agent" ? `🤝 Consulting ${input.agent_name}` :
          `🔧 Tool: ${name}`;
        emit(missionId, "task.tool_call", {
          agentName: agent.name,
          emoji: agent.emoji,
          data: { taskId: task.id, tool: name, input: requiresApproval(name) ? { pendingApproval: true } : input },
          message: `${agent.emoji} ${agent.name} → ${label}`,
        });
      },
    });

    const final = await peerReviewDraft(missionId, task, agent.division, model, system, res);

    const existingVersions = dbo.listArtifacts(missionId).filter((a) => a.taskId === task.id).length;
    const artifact = makeArtifact(missionId, task, agent.name, final.text, existingVersions + 1);
    dbo.insertArtifact(artifact);
    dbo.updateTask(task.id, {
      status: "done",
      finishedAt: Date.now(),
      costUsd: final.costUsd,
      tokensIn: final.tokensIn,
      tokensOut: final.tokensOut,
      artifactId: artifact.id,
    });
    dbo.addSpend(missionId, final.costUsd);

    emit(missionId, "task.cost", {
      data: { taskId: task.id, costUsd: final.costUsd, tokensIn: final.tokensIn, tokensOut: final.tokensOut },
    });
    emit(missionId, "artifact.created", {
      agentName: agent.name,
      emoji: agent.emoji,
      data: { artifactId: artifact.id, taskId: task.id, title: artifact.title, kind: artifact.kind },
      message: `${agent.emoji} ${agent.name} delivered: ${artifact.title}`,
    });
    emit(missionId, "task.status", {
      agentName: agent.name,
      emoji: agent.emoji,
      data: { taskId: task.id, status: "done" },
    });
    return true;
  } catch (err: any) {
    dbo.updateTask(task.id, {
      status: "failed",
      finishedAt: Date.now(),
      error: String(err?.message ?? err),
    });
    emit(missionId, "task.status", {
      agentName: agent.name,
      emoji: agent.emoji,
      data: { taskId: task.id, status: "failed" },
      message: `⚠️ ${agent.name} failed: ${task.title} — ${String(err?.message ?? err).slice(0, 120)}`,
    });
    return false;
  }
}

function projectedCost(model: string, inputChars: number, maxOutputTokens: number): number {
  const info = modelInfo(model);
  if (!info) return 0.05;
  const estimatedInputTokens = Math.ceil(inputChars / 4);
  return (estimatedInputTokens * info.priceInPerM + maxOutputTokens * info.priceOutPerM) / 1_000_000;
}

async function peerReviewDraft(
  missionId: string,
  task: Task,
  authorDivision: string,
  authorModel: string,
  authorSystem: string,
  draft: ChatResult,
): Promise<ChatResult> {
  const settings = getSettings();
  if (!settings.peerReviewEnabled) return draft;
  const mission = dbo.getMission(missionId);
  if (!mission) return draft;

  const configuredReviewers = (settings.peerReviewDivisions || "testing,security,finance")
    .split(",").map((division) => division.trim()).filter(Boolean);
  const preferred = authorDivision === "engineering"
    ? ["testing", ...configuredReviewers.filter((division) => division !== "testing")]
    : configuredReviewers;
  const crewCandidates = mission.crew
    .filter((member) => member.agentId !== "ceo" && member.agentId !== task.agentId && member.division !== authorDivision)
    .map((member) => getAgent(member.agentId)).filter((agent): agent is NonNullable<typeof agent> => Boolean(agent));
  const globalCandidates = getAgents().filter((agent) => agent.id !== task.agentId && agent.division !== authorDivision);
  const candidates = [...crewCandidates, ...globalCandidates.filter((agent) => !crewCandidates.some((item) => item.id === agent.id))];
  candidates.sort((a, b) => {
    const aRank = preferred.indexOf(a.division);
    const bRank = preferred.indexOf(b.division);
    return (aRank < 0 ? 999 : aRank) - (bRank < 0 ? 999 : bRank);
  });
  const reviewer = candidates[0];
  if (!reviewer) return draft;

  const reviewerModel = modelForAgent(reviewer.id, reviewer.division);
  const reviewInput = `MISSION:\n${mission.desire}\n\nTASK:\n${task.title}\n${task.brief}\n\nCANDIDATE DELIVERABLE:\n${draft.text.slice(0, 18_000)}`;
  const remaining = mission.budgetUsd - mission.spentUsd - draft.costUsd;
  if (remaining <= projectedCost(reviewerModel, reviewInput.length, 1_000)) {
    emit(missionId, "task.review", {
      data: { taskId: task.id, status: "skipped", reason: "budget" },
      message: `Peer review skipped for ${task.title}: insufficient reserved budget.`,
    });
    return draft;
  }

  emit(missionId, "task.review", {
    agentName: reviewer.name,
    emoji: reviewer.emoji,
    data: { taskId: task.id, reviewerAgentId: reviewer.id, status: "reviewing" },
    message: `${reviewer.name} is peer-reviewing ${task.agentName}'s deliverable.`,
  });
  const reviewerTask: Task = { ...task, agentName: reviewer.name, emoji: reviewer.emoji };
  const reviewerTools = getAgentTools(reviewer, settings);
  const review = await chat({
    model: reviewerModel,
    system: `${reviewer.persona}\n\nYou are the independent cross-division reviewer. Check correctness, safety, completeness, and testability. If code is present and sandbox tools are available, run a focused validation. Begin with exactly VERDICT: PASS or VERDICT: REVISE, then give concise evidence and required changes.`,
    user: reviewInput,
    maxTokens: 1_000,
    tools: reviewerTools.length ? reviewerTools : undefined,
    executeToolFn: async (name, input) => {
      const decision = await gateToolCall(reviewerTask, name, input);
      if (!decision.approved) return `WAIT_FOR_APPROVAL result: ${decision.message}`;
      return executeTool(name, decision.input, { missionId });
    },
    onToolCall: (name, input) => emit(missionId, "task.tool_call", {
      agentName: reviewer.name,
      emoji: reviewer.emoji,
      data: { taskId: task.id, reviewer: true, tool: name, input: requiresApproval(name) ? { pendingApproval: true } : input },
      message: `${reviewer.name} is validating with ${name}.`,
    }),
  });
  const feedback = review.text.slice(0, 8_000);
  const passed = /^\s*VERDICT:\s*PASS\b/i.test(feedback);
  let final: ChatResult = {
    ...draft,
    costUsd: draft.costUsd + review.costUsd,
    tokensIn: draft.tokensIn + review.tokensIn,
    tokensOut: draft.tokensOut + review.tokensOut,
  };

  if (!passed) {
    const revisionInput = `Revise your candidate deliverable using the independent review. Return only the improved final deliverable.\n\nORIGINAL TASK:\n${task.title}\n${task.brief}\n\nCANDIDATE:\n${draft.text.slice(0, 16_000)}\n\nREVIEW:\n${feedback}`;
    const remainingAfterReview = remaining - review.costUsd;
    if (remainingAfterReview > projectedCost(authorModel, revisionInput.length, 2_200)) {
      const revision = await chat({ model: authorModel, system: authorSystem, user: revisionInput, maxTokens: 2_200 });
      final = {
        ...revision,
        costUsd: final.costUsd + revision.costUsd,
        tokensIn: final.tokensIn + revision.tokensIn,
        tokensOut: final.tokensOut + revision.tokensOut,
      };
    }
  }

  const reviewStatus = passed ? "passed" : final.text === draft.text ? "advisory" : "revised";
  dbo.updateTask(task.id, { reviewerAgentName: reviewer.name, reviewFeedback: feedback, reviewStatus });
  emit(missionId, "task.review", {
    agentName: reviewer.name,
    emoji: reviewer.emoji,
    data: { taskId: task.id, reviewerAgentId: reviewer.id, status: reviewStatus, feedback },
    message: passed
      ? `${reviewer.name} approved ${task.agentName}'s deliverable.`
      : reviewStatus === "revised"
        ? `${task.agentName} revised the deliverable after ${reviewer.name}'s review.`
        : `${reviewer.name} left advisory feedback; budget prevented another revision.`,
  });
  return final;
}

/** Reset a single failed/blocked task (and any downstream blocked tasks) then re-run that sub-graph. */
export async function retryTask(taskId: string): Promise<void> {
  const task = dbo.getTask(taskId);
  if (!task || (task.status !== "failed" && task.status !== "blocked")) return;

  const missionId = task.missionId;
  const mission = dbo.getMission(missionId);
  if (!mission) return;

  const allTasks = dbo.listTasks(missionId);

  // Collect the failed task + any downstream tasks that are blocked/failed because of it.
  const toReset = new Set<string>([taskId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const t of allTasks) {
      if (!toReset.has(t.id) && (t.status === "blocked" || t.status === "failed") && t.dependsOn.some((d) => toReset.has(d))) {
        toReset.add(t.id);
        changed = true;
      }
    }
  }

  // Reset the target task. If all its deps are already done it goes straight to "ready".
  const depsAllDone = task.dependsOn.every((d) => allTasks.find((t) => t.id === d)?.status === "done");
  dbo.updateTask(taskId, { status: depsAllDone ? "ready" : "todo", error: undefined, startedAt: undefined, finishedAt: undefined });
  emit(missionId, "task.status", { data: { taskId, status: depsAllDone ? "ready" : "todo" }, message: `🔄 Retrying: ${task.title}` });

  // Reset downstream blocked/failed tasks to "todo".
  for (const t of allTasks) {
    if (toReset.has(t.id) && t.id !== taskId) {
      dbo.updateTask(t.id, { status: "todo", error: undefined, finishedAt: undefined });
      emit(missionId, "task.status", { data: { taskId: t.id, status: "todo" } });
    }
  }

  // Reactivate the mission.
  dbo.updateMission(missionId, { status: "running", error: undefined, finishedAt: undefined });
  emit(missionId, "mission.status", {
    agentName: "CEO", emoji: "🧑‍💼",
    data: { status: "running" },
    message: `🔄 Retrying ${task.emoji} ${task.agentName}: ${task.title}…`,
  });

  // Run only the reset sub-graph in topological order.
  // Pre-seed "done" from tasks outside the sub-graph that are already complete.
  const done = new Set(allTasks.filter((t) => !toReset.has(t.id) && t.status === "done").map((t) => t.id));
  const subgraph = allTasks.filter((t) => toReset.has(t.id));
  const order = topoSort(subgraph);
  let anyFailed = false;

  for (const t of order) {
    if (abortedMissions.has(missionId)) { abortedMissions.delete(missionId); return; }

    const fresh = dbo.getTask(t.id)!;
    const current = dbo.getMission(missionId)!;
    if (current.spentUsd >= current.budgetUsd) {
      dbo.updateMission(missionId, { status: "blocked" });
      emit(missionId, "mission.status", { data: { status: "blocked" }, message: `Budget cap reached — retry paused.` });
      return;
    }
    if (!fresh.dependsOn.every((d) => done.has(d))) {
      dbo.updateTask(fresh.id, { status: "blocked" });
      emit(missionId, "task.status", { data: { taskId: fresh.id, status: "blocked" }, message: `⛔ ${fresh.agentName}'s task blocked by upstream failure.` });
      anyFailed = true;
      continue;
    }
    const ok = await runTask(missionId, fresh, mission.modelOverride);
    if (ok) done.add(fresh.id);
    else anyFailed = true;
  }

  if (abortedMissions.has(missionId)) { abortedMissions.delete(missionId); return; }

  // Final mission status — check all tasks, not just the sub-graph.
  const stillFailed = dbo.listTasks(missionId).some((t) => t.status === "failed" || t.status === "blocked");
  dbo.updateMission(missionId, { status: stillFailed ? "failed" : "completed", finishedAt: Date.now() });
  emit(missionId, "mission.status", {
    agentName: "CEO", emoji: "🧑‍💼",
    data: { status: stillFailed ? "failed" : "completed" },
    message: stillFailed ? "🧑‍💼 CEO: retry ended with failures." : "🧑‍💼 CEO: retry succeeded — all tasks complete! 🎉",
  });
}

function buildContext(missionId: string, task: Task): string {
  if (task.dependsOn.length === 0) return "";
  const artifacts = dbo.listArtifacts(missionId);
  const upstream = artifacts.filter((a) => task.dependsOn.includes(a.taskId));
  if (upstream.length === 0) return "";
  const blocks = upstream
    .map((a) => `### From ${a.agentName} — ${a.title}\n${truncate(a.content, 4000)}`)
    .join("\n\n");
  return `\n\nUPSTREAM DELIVERABLES (build on these):\n${blocks}`;
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "\n…[truncated]" : s;
}

function makeArtifact(missionId: string, task: Task, agentName: string, content: string, version = 1): Artifact {
  const { kind, language } = classify(content);
  return {
    id: nanoid(),
    missionId,
    taskId: task.id,
    agentName,
    title: task.title,
    kind,
    language,
    content,
    version,
    createdAt: Date.now(),
  };
}

function classify(content: string): { kind: ArtifactKind; language?: string } {
  const fence = content.match(/```(\w+)?/);
  const fenceCount = (content.match(/```/g) ?? []).length;
  const codeRatio = (content.match(/```[\s\S]*?```/g)?.join("").length ?? 0) / Math.max(1, content.length);
  if (fenceCount >= 2 && codeRatio > 0.6) return { kind: "code", language: fence?.[1] || "text" };
  return { kind: "markdown" };
}
