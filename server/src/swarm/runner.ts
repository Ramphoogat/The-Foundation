import { EventEmitter } from "node:events";
import { nanoid } from "nanoid";
import type { SwarmCanvasNode, SwarmCanvasEdge, SwarmNodeStatus, SwarmStreamEvent } from "@founder/shared";
import { dbo } from "../db.js";
import { chat } from "../providers/engine.js";
import { getAgent } from "../agents/registry.js";
import { getSettings } from "../settings.js";
import { sendMessage, FUNCTIONAL } from "../gateways/send.js";

// Per-run event bus. Keyed by runId. The SSE route subscribes/unsubscribes per client.
export const swarmBus = new EventEmitter();
swarmBus.setMaxListeners(0);

function emitSwarm(runId: string, event: SwarmStreamEvent) {
  swarmBus.emit(runId, event);
}

function updateNode(runId: string, nodeId: string, status: SwarmNodeStatus, output?: string) {
  const run = dbo.getSwarmRun(runId);
  if (!run) return;
  const nodeStatuses = { ...run.nodeStatuses, [nodeId]: status };
  const nodeOutputs = output !== undefined
    ? { ...run.nodeOutputs, [nodeId]: output }
    : run.nodeOutputs;
  dbo.updateSwarmRun(runId, { nodeStatuses, nodeOutputs });
  emitSwarm(runId, { type: "node.status", nodeId, status, output });
}

// Kahn's algorithm topological sort. Nodes with no predecessors come first.
function topoSort(nodes: SwarmCanvasNode[], edges: SwarmCanvasEdge[]): SwarmCanvasNode[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of nodes) { inDegree.set(n.id, 0); adj.set(n.id, []); }
  for (const e of edges) {
    adj.get(e.source)?.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }
  const queue = nodes.filter(n => (inDegree.get(n.id) ?? 0) === 0);
  const result: SwarmCanvasNode[] = [];
  while (queue.length > 0) {
    const node = queue.shift()!;
    result.push(node);
    for (const targetId of (adj.get(node.id) ?? [])) {
      const deg = (inDegree.get(targetId) ?? 1) - 1;
      inDegree.set(targetId, deg);
      if (deg === 0) {
        const t = nodes.find(n => n.id === targetId);
        if (t) queue.push(t);
      }
    }
  }
  return result;
}

// Build the text input for a node from all predecessor outputs that have
// edges pointing to it. Multiple predecessors get concatenated.
function buildInput(
  nodeId: string,
  edges: SwarmCanvasEdge[],
  outputs: Record<string, string>,
  nodes: SwarmCanvasNode[],
  fallback: string,
): string {
  const incoming = edges.filter(e => e.target === nodeId);
  if (incoming.length === 0) return fallback;
  const parts = incoming
    .map(e => outputs[e.source])
    .filter(Boolean);
  return parts.length > 0 ? parts.join("\n\n---\n\n") : fallback;
}

// Determine whether a node should run based on its incoming edges + predecessor statuses.
function shouldRun(
  nodeId: string,
  edges: SwarmCanvasEdge[],
  statuses: Record<string, SwarmNodeStatus>,
): boolean {
  const incoming = edges.filter(e => e.target === nodeId);
  if (incoming.length === 0) return true; // no predecessors → always run
  return incoming.some(e => {
    const src = statuses[e.source];
    const cond = e.condition ?? "always";
    if (cond === "always") return src === "done" || src === "failed"; // any completion
    if (cond === "success") return src === "done";
    if (cond === "failure") return src === "failed";
    return false;
  });
}

export async function runSwarm(workspaceId: string, desire: string): Promise<string> {
  const workspace = dbo.getWorkspace(workspaceId);
  if (!workspace) throw new Error("Workspace not found");

  const runId = nanoid();
  const nodeStatuses: Record<string, SwarmNodeStatus> = {};
  for (const n of workspace.nodes) nodeStatuses[n.id] = "idle";

  dbo.insertSwarmRun({
    id: runId,
    workspaceId,
    status: "running",
    nodeStatuses,
    nodeOutputs: {},
    startedAt: Date.now(),
  });

  // Fire-and-forget: caller returns runId immediately, execution happens async.
  void (async () => {
    const outputs: Record<string, string> = {};
    const statuses: Record<string, SwarmNodeStatus> = {};
    const settings = getSettings();

    try {
      const sorted = topoSort(workspace.nodes, workspace.edges);

      // Find the start node prompt (or use the provided desire)
      const startNode = workspace.nodes.find(n => n.data.kind === "start");
      const startPrompt = startNode?.data.prompt?.trim() || desire;

      for (const node of sorted) {
        const { kind } = node.data;

        // Note nodes are decorative only.
        if (kind === "note") continue;

        if (!shouldRun(node.id, workspace.edges, statuses)) {
          statuses[node.id] = "skipped";
          updateNode(runId, node.id, "skipped");
          continue;
        }

        if (kind === "start") {
          statuses[node.id] = "done";
          outputs[node.id] = startPrompt;
          updateNode(runId, node.id, "done", startPrompt);
          continue;
        }

        updateNode(runId, node.id, "running");

        try {
          if (kind === "agent") {
            const agentId = node.data.agentId;
            if (!agentId) throw new Error("No agent assigned to this node");
            const agent = getAgent(agentId);
            if (!agent) throw new Error(`Agent "${agentId}" not found`);

            const userInput = buildInput(node.id, workspace.edges, outputs, workspace.nodes, startPrompt);
            let accumulated = "";

            const result = await chat({
              model: settings.defaultModel,
              system: agent.persona,
              user: userInput,
              onDelta: (chunk) => {
                accumulated += chunk;
                emitSwarm(runId, { type: "node.delta", nodeId: node.id, delta: chunk });
              },
            });

            const output = result.text || accumulated;
            outputs[node.id] = output;
            statuses[node.id] = "done";
            updateNode(runId, node.id, "done", output);

          } else if (kind === "gateway") {
            const platform = node.data.gatewayPlatform;
            if (!platform || !FUNCTIONAL.has(platform)) {
              throw new Error(`Gateway "${platform}" is not connected`);
            }
            const text = buildInput(node.id, workspace.edges, outputs, workspace.nodes, startPrompt);
            const result = await sendMessage(platform, text);
            if (!result.ok) throw new Error(result.error ?? "Gateway send failed");
            const output = `Sent to ${platform}`;
            outputs[node.id] = output;
            statuses[node.id] = "done";
            updateNode(runId, node.id, "done", output);
          }

        } catch (err: any) {
          const msg = err?.message ?? "Unknown error";
          outputs[node.id] = msg;
          statuses[node.id] = "failed";
          updateNode(runId, node.id, "failed", msg);
        }
      }

      dbo.updateSwarmRun(runId, { status: "completed", endedAt: Date.now() });
      emitSwarm(runId, { type: "run.done", status: "completed" });

    } catch (err: any) {
      const msg = err?.message ?? "Swarm run failed";
      dbo.updateSwarmRun(runId, { status: "failed", endedAt: Date.now(), error: msg });
      emitSwarm(runId, { type: "run.done", status: "failed", error: msg });
    }
  })();

  return runId;
}

export function abortSwarmRun(runId: string) {
  const run = dbo.getSwarmRun(runId);
  if (!run || run.status !== "running") return;
  dbo.updateSwarmRun(runId, { status: "aborted", endedAt: Date.now() });
  emitSwarm(runId, { type: "run.done", status: "failed", error: "Aborted by user" });
}
