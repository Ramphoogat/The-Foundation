import type { PlanResult, CrewMember } from "@founder/shared";
import { agentCatalog, getAgent } from "../agents/registry.js";
import { chat } from "../providers/engine.js";
import { getSettings } from "../settings.js";
import { buildPlannerMemoryContext } from "../memory/extractor.js";

// The orchestrator is the "Chief of Staff". Given the founder's desire and the full agent
// catalog, it (1) writes a one-paragraph strategy, (2) hand-picks a crew with rationale,
// and (3) decomposes the work into an ordered task graph with dependencies. It runs on the
// model chosen in Settings (any provider). There is NO simulated/heuristic fallback — if the
// model call or its output is invalid, planning fails loudly with the real error.

const PLANNER_SYSTEM = `You are the **CEO** of an AI agency. The founder brings you a desire — something they want built or accomplished. You command a roster of 200+ specialist agents and you decide who to hire and how the work flows.

Your job: speak as the CEO, hire the smallest effective crew, and write a clear ordered plan.

Rules:
- "strategy" is your one-paragraph briefing to the founder, written in first person as the CEO. Tell them how you're going to tackle this and who you're bringing on.
- Hire 3-7 agents. Prefer specialists whose description truly fits. Always include relevant cross-functional coverage (design + engineering + QA for a product; strategy + content + channel for a campaign).
- For each hire, give a "rationale" written as the CEO explaining the hire (e.g. "Bringing on the Frontend Developer because the landing page needs production-grade React.").
- Produce 4-9 tasks. Each task is assigned to exactly one agent from the crew. Order matters: use dependsOn so the work flows in a clear sequence. The final task should synthesize/assemble the deliverable.
- Task briefs are concrete and outcome-oriented (1-2 sentences). Reference what upstream tasks produce.
- Respond with ONLY valid minified JSON, no prose, no markdown fences.

JSON shape:
{"strategy":"CEO briefing","crew":[{"agentId":"...","rationale":"CEO's reason for the hire"}],"tasks":[{"id":"t1","title":"...","brief":"...","agentId":"...","dependsOn":[]}]}`;

export async function plan(desire: string, modelOverride?: string): Promise<PlanResult> {
  // Errors here (provider/auth/parse) propagate to the mission lifecycle, which marks the
  // mission failed with the real message. Nothing is fabricated.
  const memoryContext = buildPlannerMemoryContext(desire);
  const userPrompt = memoryContext
    ? `AGENT CATALOG (id | name (division): description):\n${agentCatalog()}\n\n---\n${memoryContext}\n\n---\nFOUNDER'S DESIRE:\n${desire}\n\nReturn the plan JSON now.`
    : `AGENT CATALOG (id | name (division): description):\n${agentCatalog()}\n\n---\nFOUNDER'S DESIRE:\n${desire}\n\nReturn the plan JSON now.`;

  const res = await chat({
    model: modelOverride ?? getSettings().plannerModel,
    system: PLANNER_SYSTEM,
    maxTokens: 2200,
    user: userPrompt,
  });

  const parsed = extractJson(res.text);
  if (!parsed) throw new Error("The Chief of Staff returned an unparseable plan. Try again or pick a stronger planner model in Settings.");

  const norm = normalize(parsed);
  if (!norm) throw new Error("The planner did not select any valid agents or tasks.");
  return norm;
}

function extractJson(raw: string): any {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

function normalize(parsed: any): PlanResult | null {
  const crew: CrewMember[] = [];
  for (const c of parsed.crew ?? []) {
    const a = getAgent(c.agentId);
    if (!a) continue;
    crew.push({
      agentId: a.id,
      agentName: a.name,
      division: a.division,
      emoji: a.emoji,
      color: a.color,
      rationale: String(c.rationale ?? ""),
    });
  }
  const crewIds = new Set(crew.map((c) => c.agentId));
  const tasks = (parsed.tasks ?? [])
    .filter((t: any) => crewIds.has(t.agentId))
    .map((t: any, i: number) => ({
      id: t.id || `t${i + 1}`,
      title: String(t.title ?? `Task ${i + 1}`),
      brief: String(t.brief ?? ""),
      agentId: t.agentId,
      dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn : [],
    }));

  if (crew.length === 0 || tasks.length === 0) return null;
  return { strategy: String(parsed.strategy ?? ""), crew, tasks };
}
