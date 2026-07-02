import { nanoid } from "nanoid";
import type { CrewMember, Mission, MissionTemplate, PendingPlanTask, Task } from "@founder/shared";
import { dbo } from "../db.js";
import { emit } from "../events.js";
import { getAgent } from "../agents/registry.js";
import { getSettings } from "../settings.js";
import { plan } from "./planner.js";
import { runMission } from "./executor.js";

// End-to-end mission lifecycle:
//   create → CEO plans → "awaiting_approval" → user approves → execute
// Planning runs in the background immediately; the dashboard follows via SSE.

/** The CEO is a synthetic crew member that appears at the head of every mission's crew. */
export const CEO: CrewMember = {
  agentId: "ceo",
  agentName: "CEO",
  division: "leadership",
  emoji: "🧑‍💼",
  color: "#e8b04b",
  rationale: "Reviews your desire, hires the right specialists, and dispatches the work.",
};

export async function createMission(
  desire: string,
  title?: string,
  sessionId = "default",
  modelOverride?: string,
): Promise<Mission> {
  const now = Date.now();
  const mission: Mission = {
    id: nanoid(),
    sessionId: dbo.getSession(sessionId) ? sessionId : "default",
    title: title?.trim() || deriveTitle(desire),
    desire: desire.trim(),
    status: "planning",
    createdAt: now,
    updatedAt: now,
    budgetUsd: getSettings().missionBudgetUsd,
    spentUsd: 0,
    crew: [],
    modelOverride,
  };
  dbo.insertMission(mission);
  emit(mission.id, "mission.created", {
    message: `New mission: ${mission.title}`,
    data: { mission },
  });

  // Plan asynchronously — execution waits for user approval.
  void planAndAwaitApproval(mission.id);
  return mission;
}

async function planAndAwaitApproval(missionId: string): Promise<void> {
  try {
    emit(missionId, "mission.planning", {
      agentName: CEO.agentName,
      emoji: CEO.emoji,
      message: `${CEO.emoji} CEO is reviewing your request and assembling a plan…`,
    });

    const mission = dbo.getMission(missionId)!;
    const result = await plan(mission.desire, mission.modelOverride);

    const crewWithCeo = [CEO, ...result.crew];
    dbo.updateMission(missionId, { crew: crewWithCeo, strategy: result.strategy });

    emit(missionId, "mission.strategy", {
      agentName: CEO.agentName,
      emoji: CEO.emoji,
      message: `${CEO.emoji} CEO: ${result.strategy}`,
      data: { strategy: result.strategy },
    });
    for (const hire of result.crew) {
      emit(missionId, "mission.crew", {
        agentName: CEO.agentName,
        emoji: CEO.emoji,
        message: `${CEO.emoji} CEO hired ${hire.emoji} ${hire.agentName} — ${hire.rationale}`,
        data: { hire },
      });
    }

    // Build pending task list — enrich with agent name + emoji from the registry.
    const pendingTasks: PendingPlanTask[] = result.tasks.map((t) => {
      const agent = getAgent(t.agentId);
      return {
        id: t.id,
        title: t.title,
        brief: t.brief,
        agentId: t.agentId,
        agentName: agent?.name ?? t.agentId,
        emoji: agent?.emoji ?? "🤖",
        dependsOn: t.dependsOn,
      };
    });

    dbo.updateMission(missionId, { status: "awaiting_approval", pendingTasks });
    emit(missionId, "mission.status", {
      agentName: CEO.agentName,
      emoji: CEO.emoji,
      data: { status: "awaiting_approval" },
      message: `${CEO.emoji} CEO: plan ready — ${pendingTasks.length} tasks across ${result.crew.length} specialists. Awaiting your approval.`,
    });
  } catch (err: any) {
    const msg = String(err?.message ?? err);
    dbo.updateMission(missionId, { status: "failed", error: msg, finishedAt: Date.now() });
    emit(missionId, "mission.status", {
      data: { status: "failed" },
      message: `Mission failed during planning: ${msg}`,
    });
  }
}

/** Materialize the approved plan and start execution. */
export async function approveMission(missionId: string, taskOverride?: PendingPlanTask[]): Promise<void> {
  const mission = dbo.getMission(missionId);
  if (!mission || mission.status !== "awaiting_approval") return;

  const pending = taskOverride ?? mission.pendingTasks ?? [];
  if (pending.length === 0) {
    dbo.updateMission(missionId, { status: "failed" });
    return;
  }

  emit(missionId, "mission.crew", {
    agentName: CEO.agentName,
    emoji: CEO.emoji,
    message: `${CEO.emoji} CEO: plan approved — dispatching ${pending.length} tasks now.`,
    data: { crew: mission.crew },
  });

  // Materialize tasks.
  pending.forEach((t, i) => {
    const task: Task = {
      id: `${missionId}:${t.id}`,
      missionId,
      title: t.title,
      brief: t.brief,
      agentId: t.agentId,
      agentName: t.agentName,
      emoji: t.emoji,
      status: "triage",
      dependsOn: t.dependsOn.map((d) => `${missionId}:${d}`),
      order: i,
      createdAt: Date.now(),
      costUsd: 0,
      tokensIn: 0,
      tokensOut: 0,
    };
    dbo.insertTask(task);
    emit(missionId, "task.created", { data: { task } });
  });

  // Clear pending tasks and start execution.
  dbo.updateMission(missionId, { pendingTasks: undefined });
  await runMission(missionId, mission.modelOverride);
}

/** Reject the pending plan — marks the mission failed. */
export function rejectMission(missionId: string): void {
  const mission = dbo.getMission(missionId);
  if (!mission || mission.status !== "awaiting_approval") return;
  dbo.updateMission(missionId, { status: "failed", pendingTasks: undefined });
  emit(missionId, "mission.status", {
    agentName: CEO.agentName,
    emoji: CEO.emoji,
    data: { status: "failed" },
    message: `${CEO.emoji} CEO: plan rejected by founder.`,
  });
}

/** Save a completed mission's plan as a reusable template. */
export function saveMissionAsTemplate(missionId: string, name: string): MissionTemplate {
  const mission = dbo.getMission(missionId);
  if (!mission) throw new Error("Mission not found");
  if (mission.status !== "completed") throw new Error("Only completed missions can be saved as templates");

  const tasks = dbo.listTasks(missionId);
  const pendingTasks: PendingPlanTask[] = tasks.map((t, i) => ({
    id: `t${i + 1}`,
    title: t.title,
    brief: t.brief,
    agentId: t.agentId,
    agentName: t.agentName,
    emoji: t.emoji,
    dependsOn: t.dependsOn
      .map((depId) => {
        const idx = tasks.findIndex((x) => x.id === depId);
        return idx >= 0 ? `t${idx + 1}` : "";
      })
      .filter(Boolean),
  }));

  const template: MissionTemplate = {
    id: nanoid(),
    name: name.trim() || mission.title,
    description: mission.desire.slice(0, 200),
    strategy: mission.strategy ?? "",
    crew: mission.crew.filter((m) => m.agentId !== "ceo"),
    tasks: pendingTasks,
    createdAt: Date.now(),
    sourceMissionId: missionId,
  };

  dbo.upsertTemplate(template);
  return template;
}

/** Create a mission from a template — goes straight to awaiting_approval, skipping planning. */
export async function createMissionFromTemplate(
  templateId: string,
  desire: string,
  sessionId = "default",
  modelOverride?: string,
): Promise<Mission> {
  const template = dbo.getTemplate(templateId);
  if (!template) throw new Error("Template not found");

  const now = Date.now();
  const mission: Mission = {
    id: nanoid(),
    sessionId: dbo.getSession(sessionId) ? sessionId : "default",
    title: deriveTitle(desire || template.description),
    desire: (desire || template.description).trim(),
    status: "awaiting_approval",
    createdAt: now,
    updatedAt: now,
    budgetUsd: getSettings().missionBudgetUsd,
    spentUsd: 0,
    crew: [CEO, ...template.crew],
    strategy: template.strategy,
    pendingTasks: template.tasks,
    modelOverride,
  };

  dbo.insertMission(mission);
  emit(mission.id, "mission.created", {
    message: `Mission from template "${template.name}": ${mission.title}`,
    data: { mission },
  });
  emit(mission.id, "mission.strategy", {
    agentName: CEO.agentName,
    emoji: CEO.emoji,
    message: `${CEO.emoji} CEO: loaded plan from template "${template.name}" — ${template.tasks.length} tasks ready.`,
    data: { strategy: template.strategy },
  });
  emit(mission.id, "mission.status", {
    agentName: CEO.agentName,
    emoji: CEO.emoji,
    data: { status: "awaiting_approval" },
    message: `${CEO.emoji} CEO: template loaded — ${template.tasks.length} tasks across ${template.crew.length} specialists. Awaiting your approval.`,
  });

  return mission;
}

function deriveTitle(desire: string): string {
  const first = desire.trim().split("\n")[0];
  return first.length > 60 ? first.slice(0, 57) + "…" : first;
}

export function snapshot(missionId: string) {
  const mission = dbo.getMission(missionId);
  if (!mission) return null;
  return {
    mission,
    tasks: dbo.listTasks(missionId),
    artifacts: dbo.listArtifacts(missionId),
    events: dbo.listEvents(missionId),
    approvals: dbo.listApprovals(missionId),
  };
}
