import { nanoid } from "nanoid";
import type { ApprovalRequest, Task } from "@founder/shared";
import { dbo } from "../db.js";
import { emit } from "../events.js";
import { getSettings } from "../settings.js";

interface ApprovalOutcome {
  approved: boolean;
  input: Record<string, unknown>;
  message: string;
}

type Resolver = (outcome: ApprovalOutcome) => void;
const waiters = new Map<string, Resolver>();

function signature(input: Record<string, unknown>): string {
  const sort = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sort);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, sort(item)]));
    }
    return value;
  };
  return JSON.stringify(sort(input));
}

export function requiresApproval(toolName: string): boolean {
  const settings = getSettings();
  if (!settings.hitlEnabled) return false;
  const gated = (settings.hitlTools ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  return gated.includes(toolName);
}

function reusableApproval(taskId: string, toolName: string, input: Record<string, unknown>): ApprovalRequest | undefined {
  const inputSignature = signature(input);
  return dbo.listApprovals()
    .find((approval) => approval.taskId === taskId
      && approval.toolName === toolName
      && approval.status === "approved"
      && !approval.consumedAt
      && signature(approval.input) === inputSignature);
}

function restoreExecution(task: Task): void {
  if (dbo.getMission(task.missionId)?.status === "aborted") return;
  dbo.updateTask(task.id, { status: "running" });
  dbo.updateMission(task.missionId, { status: "running" });
  emit(task.missionId, "task.status", {
    agentName: task.agentName,
    emoji: task.emoji,
    data: { taskId: task.id, status: "running" },
  });
}

export async function gateToolCall(
  task: Task,
  toolName: string,
  input: Record<string, unknown>,
): Promise<ApprovalOutcome> {
  if (!requiresApproval(toolName)) return { approved: true, input, message: "Approval not required." };

  const reusable = reusableApproval(task.id, toolName, input);
  if (reusable) {
    dbo.updateApproval(reusable.id, { consumedAt: Date.now() });
    return {
      approved: true,
      input: reusable.resolvedInput ?? input,
      message: "Using the founder's previously approved payload.",
    };
  }

  const approval: ApprovalRequest = {
    id: nanoid(),
    missionId: task.missionId,
    taskId: task.id,
    agentName: task.agentName,
    toolName,
    input,
    status: "pending",
    createdAt: Date.now(),
  };
  dbo.insertApproval(approval);
  dbo.updateTask(task.id, { status: "waiting_approval" });
  dbo.updateMission(task.missionId, { status: "waiting_for_approval" });
  emit(task.missionId, "approval.requested", {
    agentName: task.agentName,
    emoji: task.emoji,
    data: { approvalId: approval.id, taskId: task.id, toolName, status: "pending" },
    message: `${task.agentName} is waiting for approval to run ${toolName}.`,
  });
  emit(task.missionId, "mission.status", {
    data: { status: "waiting_for_approval", approvalId: approval.id },
    message: `WAIT_FOR_APPROVAL: ${toolName} is paused for founder review.`,
  });

  const timeoutMs = Math.max(1, Math.min(getSettings().hitlTimeoutMinutes ?? 30, 1_440)) * 60_000;
  return new Promise<ApprovalOutcome>((resolve) => {
    const timer = setTimeout(() => {
      if (!waiters.delete(approval.id)) return;
      dbo.updateApproval(approval.id, { status: "expired", resolvedAt: Date.now(), note: "Approval timed out." });
      restoreExecution(task);
      emit(task.missionId, "approval.resolved", {
        data: { approvalId: approval.id, status: "expired" },
        message: `${toolName} approval expired and was rejected automatically.`,
      });
      resolve({ approved: false, input, message: "Approval timed out; the tool call was not executed." });
    }, timeoutMs);
    timer.unref?.();
    waiters.set(approval.id, (outcome) => {
      clearTimeout(timer);
      restoreExecution(task);
      resolve(outcome);
    });
  });
}

export function resolveApproval(
  id: string,
  decision: "approve" | "reject",
  resolvedInput?: Record<string, unknown>,
  note?: string,
): { approval: ApprovalRequest; resumed: boolean } {
  const approval = dbo.getApproval(id);
  if (!approval) throw new Error("Approval request not found.");
  if (approval.status !== "pending") throw new Error("Approval request has already been resolved.");

  const approved = decision === "approve";
  const patch: Partial<ApprovalRequest> = {
    status: approved ? "approved" : "rejected",
    resolvedAt: Date.now(),
    resolvedInput: approved ? (resolvedInput ?? approval.input) : undefined,
    note,
  };
  dbo.updateApproval(id, patch);
  const updated = { ...approval, ...patch } as ApprovalRequest;
  const waiter = waiters.get(id);
  if (waiter) {
    waiters.delete(id);
    if (approved) dbo.updateApproval(id, { consumedAt: Date.now() });
    waiter({
      approved,
      input: approved ? (resolvedInput ?? approval.input) : approval.input,
      message: approved ? "Founder approved the tool call." : `Founder rejected the tool call${note ? `: ${note}` : "."}`,
    });
  } else {
    const task = dbo.getTask(approval.taskId);
    if (task) dbo.updateTask(task.id, { status: "failed", error: approved ? "Approval granted after execution was interrupted; retrying." : "Tool call rejected by founder." });
    if (dbo.getMission(approval.missionId)?.status !== "aborted") {
      dbo.updateMission(approval.missionId, { status: approved ? "blocked" : "failed" });
    }
  }
  emit(approval.missionId, "approval.resolved", {
    data: { approvalId: id, status: updated.status, resumed: Boolean(waiter) },
    message: `${approval.toolName} was ${approved ? "approved" : "rejected"} by the founder.`,
  });
  return { approval: updated, resumed: Boolean(waiter) };
}

export function expireStaleApprovals(): void {
  const now = Date.now();
  const timeoutMs = Math.max(1, Math.min(getSettings().hitlTimeoutMinutes ?? 30, 1_440)) * 60_000;
  for (const approval of dbo.listApprovals().filter((item) => item.status === "pending" && now - item.createdAt > timeoutMs)) {
    dbo.updateApproval(approval.id, { status: "expired", resolvedAt: now, note: "Server recovery expired this stale request." });
    const task = dbo.getTask(approval.taskId);
    if (task) dbo.updateTask(task.id, { status: "failed", error: "Approval expired during server interruption." });
    dbo.updateMission(approval.missionId, { status: "blocked" });
  }
}

export function cancelMissionApprovals(missionId: string): void {
  for (const approval of dbo.listApprovals(missionId).filter((item) => item.status === "pending")) {
    resolveApproval(approval.id, "reject", undefined, "Mission aborted by founder.");
  }
}
