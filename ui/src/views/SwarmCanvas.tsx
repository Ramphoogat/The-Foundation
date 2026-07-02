import { useCallback, useEffect, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type Connection,
  type NodeTypes,
  type EdgeTypes,
  Handle,
  Position,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
  MarkerType,
  Panel,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Play, Square, Save, Plus, Trash2, ChevronDown, ChevronRight,
  Zap, MessageSquare, GitBranch, StickyNote, Search, X,
  CheckCircle2, XCircle, Loader2, SkipForward, AlertCircle, HelpCircle,
} from "lucide-react";
import { nanoid } from "nanoid";
import type {
  Agent, Division, Gateway, SwarmNodeData, SwarmNodeStatus, SwarmStreamEvent, SwarmWorkspace,
} from "@founder/shared";
import { api } from "../api";

// ── status colours ──────────────────────────────────────────────────────────
const STATUS: Record<SwarmNodeStatus, { border: string; glow: string; pulse: boolean }> = {
  idle:    { border: "var(--line-soft)",  glow: "none",                               pulse: false },
  running: { border: "#e8b04b",           glow: "0 0 0 3px #e8b04b44",               pulse: true  },
  done:    { border: "#5fe3a1",           glow: "0 0 0 3px #5fe3a133",               pulse: false },
  failed:  { border: "#ff7a6b",           glow: "0 0 0 3px #ff7a6b33",               pulse: false },
  skipped: { border: "var(--line-faint)", glow: "none",                               pulse: false },
};

const STATUS_ICON: Record<SwarmNodeStatus, JSX.Element> = {
  idle:    <></>,
  running: <Loader2 size={12} className="spin" style={{ color: "#e8b04b" }} />,
  done:    <CheckCircle2 size={12} style={{ color: "#5fe3a1" }} />,
  failed:  <XCircle size={12} style={{ color: "#ff7a6b" }} />,
  skipped: <SkipForward size={12} style={{ color: "var(--paper-faint)" }} />,
};

// ── shared handle style ──────────────────────────────────────────────────────
const HANDLE_STYLE = {
  width: 10, height: 10,
  background: "var(--ink-700)",
  border: "2px solid var(--line-soft)",
};
const SUCCESS_HANDLE = { ...HANDLE_STYLE, background: "#5fe3a1", borderColor: "#5fe3a1" };
const FAILURE_HANDLE = { ...HANDLE_STYLE, background: "#ff7a6b", borderColor: "#ff7a6b" };

// ── custom nodes ─────────────────────────────────────────────────────────────

function NodeShell({
  color, status, children, width = 200,
}: {
  color?: string; status: SwarmNodeStatus; children: React.ReactNode; width?: number;
}) {
  const s = STATUS[status];
  return (
    <div style={{
      width,
      background: "var(--ink-800)",
      border: `2px solid ${s.border}`,
      borderRadius: 10,
      boxShadow: s.glow,
      animation: s.pulse ? "swarmPulse 1.6s ease-in-out infinite" : "none",
      overflow: "hidden",
      fontSize: 12,
      color: "var(--paper)",
      position: "relative",
    }}>
      {color && (
        <div style={{ height: 3, background: color, width: "100%" }} />
      )}
      {children}
    </div>
  );
}

function StartNode({ data, selected }: { data: SwarmNodeData & { _status?: SwarmNodeStatus }; selected?: boolean }) {
  const status = data._status ?? "idle";
  return (
    <NodeShell status={status} color="#5fe3a1" width={180}>
      <div style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Play size={13} style={{ color: "#5fe3a1" }} />
          <span style={{ fontWeight: 700, fontSize: 11, letterSpacing: 1, color: "#5fe3a1" }}>START</span>
          <div style={{ marginLeft: "auto" }}>{STATUS_ICON[status]}</div>
        </div>
        {data.prompt ? (
          <div style={{
            fontSize: 11, color: "var(--paper-faint)", lineHeight: 1.4,
            overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical",
          }}>{data.prompt}</div>
        ) : (
          <div style={{ fontSize: 11, color: "var(--paper-faint)", fontStyle: "italic" }}>No prompt — set in sidebar</div>
        )}
      </div>
      <Handle type="source" position={Position.Right} style={HANDLE_STYLE} id="default" />
    </NodeShell>
  );
}

function AgentNode({ data, selected }: { data: SwarmNodeData & { _status?: SwarmNodeStatus; _output?: string }; selected?: boolean }) {
  const status = data._status ?? "idle";
  const [open, setOpen] = useState(false);
  return (
    <NodeShell status={status} color={data.agentColor} width={210}>
      <Handle type="target" position={Position.Left} style={HANDLE_STYLE} id="in" />
      <div style={{ padding: "10px 12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <span style={{ fontSize: 18, lineHeight: 1 }}>{data.agentEmoji ?? "🤖"}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {data.label}
            </div>
            <div style={{ fontSize: 10, color: "var(--paper-faint)", textTransform: "uppercase", letterSpacing: 0.5 }}>
              {data.agentDivision}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {STATUS_ICON[status]}
            {(status === "done" || status === "failed") && data._output && (
              <button
                onClick={() => setOpen(o => !o)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--paper-faint)", padding: 0 }}
              >
                {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              </button>
            )}
          </div>
        </div>
        {open && data._output && (
          <div style={{
            marginTop: 8, fontSize: 10, color: "var(--paper-faint)", lineHeight: 1.5,
            maxHeight: 120, overflowY: "auto", background: "var(--ink-900)", borderRadius: 5,
            padding: "6px 8px", whiteSpace: "pre-wrap", wordBreak: "break-word",
          }}>{data._output.slice(0, 600)}{data._output.length > 600 ? "…" : ""}</div>
        )}
      </div>
      {/* Success and failure output handles */}
      <Handle type="source" position={Position.Right} id="success" style={{ ...SUCCESS_HANDLE, top: "35%" }} />
      <Handle type="source" position={Position.Right} id="failure" style={{ ...FAILURE_HANDLE, top: "65%" }} />
    </NodeShell>
  );
}

const GW_ICONS: Record<string, string> = {
  telegram: "✈️", slack: "💬", discord: "🎮", sms: "📱", "home-assistant": "🏠",
};

function GatewayNode({ data }: { data: SwarmNodeData & { _status?: SwarmNodeStatus } }) {
  const status = data._status ?? "idle";
  return (
    <NodeShell status={status} color="#64c8ff" width={180}>
      <Handle type="target" position={Position.Left} style={HANDLE_STYLE} id="in" />
      <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 7 }}>
        <span style={{ fontSize: 18 }}>{GW_ICONS[data.gatewayPlatform ?? ""] ?? "📡"}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 12 }}>{data.label}</div>
          <div style={{ fontSize: 10, color: "var(--paper-faint)", textTransform: "uppercase", letterSpacing: 0.5 }}>
            {data.gatewayPlatform ?? "gateway"}
          </div>
        </div>
        {STATUS_ICON[status]}
      </div>
    </NodeShell>
  );
}

function NoteNode({ data }: { data: SwarmNodeData }) {
  return (
    <div style={{
      width: 170, background: "#3a3620", border: "1px solid #5a5230",
      borderRadius: 6, padding: "10px 12px",
      fontSize: 11, color: "#c8b878", lineHeight: 1.5, whiteSpace: "pre-wrap",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 5, opacity: 0.6 }}>
        <StickyNote size={11} /> <span style={{ fontSize: 10, letterSpacing: 0.5 }}>NOTE</span>
      </div>
      {data.noteText || "Double-click to edit"}
    </div>
  );
}

const NODE_TYPES: NodeTypes = {
  startNode: StartNode as any,
  agentNode: AgentNode as any,
  gatewayNode: GatewayNode as any,
  noteNode: NoteNode as any,
};

// ── custom labeled edge ───────────────────────────────────────────────────────
const COND_COLOR: Record<string, string> = {
  success: "#5fe3a1", failure: "#ff7a6b", always: "var(--line-soft)",
};

function ConditionEdge({
  id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition,
  data, markerEnd, style,
}: EdgeProps) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const condition = (data as any)?.condition ?? "always";
  const color = COND_COLOR[condition] ?? "var(--line-soft)";
  return (
    <>
      <BaseEdge path={path} markerEnd={markerEnd} style={{ ...style, stroke: color, strokeWidth: 2 }} />
      {condition !== "always" && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan"
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              fontSize: 9, fontWeight: 700, padding: "2px 6px",
              background: color, color: "#000", borderRadius: 10, letterSpacing: 0.5,
              pointerEvents: "none",
            }}
          >
            {condition.toUpperCase()}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const EDGE_TYPES: EdgeTypes = { conditionEdge: ConditionEdge };

const DEFAULT_EDGE_OPTIONS = {
  type: "conditionEdge",
  markerEnd: { type: MarkerType.ArrowClosed, color: "var(--line-soft)" },
  data: { condition: "always" },
};

// ── helpers ──────────────────────────────────────────────────────────────────
function nodeKindToType(kind: string): string {
  return kind + "Node";
}

function toFlowNode(n: SwarmWorkspace["nodes"][number]): Node {
  return { ...n, type: n.type, data: n.data as unknown as Record<string, unknown> };
}
function toFlowEdge(e: SwarmWorkspace["edges"][number]): Edge {
  return {
    ...e,
    type: "conditionEdge",
    markerEnd: { type: MarkerType.ArrowClosed },
    data: { condition: e.condition ?? "always" },
  };
}

// ── main view ────────────────────────────────────────────────────────────────
interface Props {
  agents: Agent[];
  divisions: Division[];
}

export function SwarmCanvasView({ agents, divisions }: Props) {
  const [workspaces, setWorkspaces] = useState<SwarmWorkspace[]>([]);
  const [activeWs, setActiveWs] = useState<SwarmWorkspace | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [wsName, setWsName] = useState("Untitled workspace");
  const [editingName, setEditingName] = useState(false);
  const [saving, setSaving] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<"idle" | "running" | "done" | "failed">("idle");
  const [search, setSearch] = useState("");
  const [nodeStatuses, setNodeStatuses] = useState<Record<string, SwarmNodeStatus>>({});
  const [nodeOutputs, setNodeOutputs] = useState<Record<string, string>>({});
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [runPrompt, setRunPrompt] = useState("");
  const [showRunDialog, setShowRunDialog] = useState(false);
  const [edgeCondition, setEdgeCondition] = useState<"always" | "success" | "failure">("always");
  const [showSidebar, setShowSidebar] = useState(true);
  const [showGuide, setShowGuide] = useState(false);
  const rfWrapper = useRef<HTMLDivElement>(null);
  const rfInstance = useRef<any>(null);
  const stopStream = useRef<(() => void) | null>(null);

  // Load workspaces + gateways on mount
  useEffect(() => {
    api.listWorkspaces().then(setWorkspaces).catch(() => {});
    api.gateways().then(setGateways).catch(() => {});
  }, []);

  // Overlay runtime status onto nodes whenever it changes
  useEffect(() => {
    setNodes(prev => prev.map(n => ({
      ...n,
      data: {
        ...n.data,
        _status: nodeStatuses[n.id] ?? "idle",
        _output: nodeOutputs[n.id],
      },
    })));
  }, [nodeStatuses, nodeOutputs]);

  // Load a workspace into the canvas
  const loadWorkspace = useCallback((ws: SwarmWorkspace) => {
    setActiveWs(ws);
    setWsName(ws.name);
    setNodes(ws.nodes.map(toFlowNode));
    setEdges(ws.edges.map(toFlowEdge));
    setNodeStatuses({});
    setNodeOutputs({});
    setRunId(null);
    setRunStatus("idle");
    stopStream.current?.();
  }, []);

  const createWorkspace = async () => {
    const ws = await api.createWorkspace("New workspace");
    setWorkspaces(prev => [ws, ...prev]);
    loadWorkspace(ws);
  };

  const saveWorkspace = async () => {
    if (!activeWs) return;
    setSaving(true);
    try {
      const saved = await api.saveWorkspace(activeWs.id, {
        name: wsName,
        nodes: nodes.map(n => ({
          id: n.id, type: n.type ?? "agentNode", position: n.position,
          data: { ...(n.data as unknown as SwarmNodeData), _status: undefined, _output: undefined } as SwarmNodeData,
        })),
        edges: edges.map(e => ({
          id: e.id, source: e.source, target: e.target,
          sourceHandle: e.sourceHandle ?? undefined,
          targetHandle: e.targetHandle ?? undefined,
          condition: ((e.data as any)?.condition ?? "always") as "always" | "success" | "failure",
        })),
      });
      setActiveWs(saved);
      setWorkspaces(prev => prev.map(w => w.id === saved.id ? saved : w));
    } finally {
      setSaving(false);
    }
  };

  const deleteWorkspace = async (id: string) => {
    await api.deleteWorkspace(id);
    setWorkspaces(prev => prev.filter(w => w.id !== id));
    if (activeWs?.id === id) {
      setActiveWs(null);
      setNodes([]);
      setEdges([]);
    }
  };

  // ── run / stop ──────────────────────────────────────────────────────────────
  const startRun = async (desire: string) => {
    if (!activeWs) return;
    await saveWorkspace();
    setShowRunDialog(false);

    // Reset statuses
    const initStatuses: Record<string, SwarmNodeStatus> = {};
    nodes.forEach(n => { initStatuses[n.id] = "idle"; });
    setNodeStatuses(initStatuses);
    setNodeOutputs({});
    setRunStatus("running");

    const { runId: id } = await api.runWorkspace(activeWs.id, desire);
    setRunId(id);

    stopStream.current?.();
    stopStream.current = api.swarmStream(id, (event: SwarmStreamEvent) => {
      if (event.type === "node.status") {
        setNodeStatuses(prev => ({ ...prev, [event.nodeId]: event.status }));
        if (event.output) setNodeOutputs(prev => ({ ...prev, [event.nodeId]: event.output! }));
      } else if (event.type === "node.delta") {
        setNodeOutputs(prev => ({
          ...prev,
          [event.nodeId]: (prev[event.nodeId] ?? "") + event.delta,
        }));
      } else if (event.type === "run.done") {
        setRunStatus(event.status === "completed" ? "done" : "failed");
        stopStream.current?.();
      }
    });
  };

  const stopRun = async () => {
    if (!runId) return;
    await api.abortSwarmRun(runId);
    stopStream.current?.();
    setRunStatus("idle");
  };

  // ── canvas drag-drop ─────────────────────────────────────────────────────────
  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!rfInstance.current || !rfWrapper.current) return;
    const raw = e.dataTransfer.getData("application/swarm-node");
    if (!raw) return;
    const nodeData: SwarmNodeData = JSON.parse(raw);
    const rect = rfWrapper.current.getBoundingClientRect();
    const pos = rfInstance.current.screenToFlowPosition({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    const newNode: Node = {
      id: nanoid(),
      type: nodeKindToType(nodeData.kind),
      position: pos,
      data: { ...nodeData, _status: "idle" } as unknown as Record<string, unknown>,
    };
    setNodes(prev => [...prev, newNode]);
  }, []);

  const onConnect = useCallback((conn: Connection) => {
    setEdges(prev => addEdge({
      ...conn,
      type: "conditionEdge",
      id: nanoid(),
      markerEnd: { type: MarkerType.ArrowClosed },
      data: { condition: edgeCondition },
    }, prev));
  }, [edgeCondition]);

  const deleteSelectedNode = () => {
    if (!selectedNodeId) return;
    setNodes(prev => prev.filter(n => n.id !== selectedNodeId));
    setEdges(prev => prev.filter(e => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setSelectedNodeId(null);
  };

  // ── sidebar panels ────────────────────────────────────────────────────────────
  const connectedGws = gateways.filter(g => g.functional && g.status === "connected");
  const filteredAgents = search
    ? agents.filter(a => a.name.toLowerCase().includes(search.toLowerCase()) || a.division.toLowerCase().includes(search.toLowerCase()))
    : agents;

  const groupedAgents = divisions.map(d => ({
    division: d,
    agents: filteredAgents.filter(a => a.division === d.id),
  })).filter(g => g.agents.length > 0);

  const selectedNode = nodes.find(n => n.id === selectedNodeId);

  const runningCount = Object.values(nodeStatuses).filter(s => s === "running").length;
  const doneCount = Object.values(nodeStatuses).filter(s => s === "done").length;
  const totalRunnable = nodes.filter(n => {
    const k = (n.data as unknown as SwarmNodeData).kind;
    return k !== "note" && k !== undefined;
  }).length;

  return (
    <div style={{ display: "flex", height: "100%", background: "var(--bg)", overflow: "hidden" }}>
      {/* ── pulse animation ── */}
      <style>{`
        @keyframes swarmPulse {
          0%, 100% { box-shadow: 0 0 0 3px transparent; }
          50% { box-shadow: 0 0 0 5px #e8b04b55; }
        }
        .react-flow__background { --xy-background-color: var(--bg) !important; }
        .react-flow__controls button { background: var(--ink-800) !important; border-color: var(--line-soft) !important; color: var(--paper) !important; }
        .react-flow__minimap { background: var(--ink-900) !important; border: 1px solid var(--line-soft); border-radius: 8px; }
        .react-flow__edge-path { stroke: var(--line-soft); }
      `}</style>

      {/* ── Left panel: workspace list + agent palette ────────────────────────── */}
      {showSidebar && (
        <div style={{
          width: 250, flexShrink: 0, borderRight: "1px solid var(--line-soft)",
          display: "flex", flexDirection: "column", background: "var(--ink-900)", zIndex: 10,
        }}>
          {/* Workspaces */}
          <div style={{ padding: "12px 12px 8px", borderBottom: "1px solid var(--line-faint)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, color: "var(--paper-faint)", textTransform: "uppercase" }}>
                Workspaces
              </span>
              <button className="btn btn-ghost" style={{ padding: "3px 8px", fontSize: 11 }} onClick={createWorkspace}>
                <Plus size={12} /> New
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 140, overflowY: "auto" }}>
              {workspaces.length === 0 && (
                <div style={{ fontSize: 11, color: "var(--paper-faint)", padding: "4px 0" }}>No workspaces yet</div>
              )}
              {workspaces.map(ws => (
                <div
                  key={ws.id}
                  onClick={() => loadWorkspace(ws)}
                  style={{
                    display: "flex", alignItems: "center", gap: 6, padding: "5px 8px",
                    borderRadius: 6, cursor: "pointer",
                    background: activeWs?.id === ws.id ? "var(--ink-700)" : "transparent",
                    border: activeWs?.id === ws.id ? "1px solid var(--line-soft)" : "1px solid transparent",
                  }}
                >
                  <GitBranch size={11} style={{ color: "var(--paper-faint)", flexShrink: 0 }} />
                  <span style={{ fontSize: 12, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {ws.name}
                  </span>
                  <button
                    onClick={e => { e.stopPropagation(); deleteWorkspace(ws.id); }}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "var(--paper-faint)", padding: 0, opacity: 0.5 }}
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Agent palette */}
          {activeWs && (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, padding: "10px 10px 8px" }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, color: "var(--paper-faint)", textTransform: "uppercase", marginBottom: 8 }}>
                Agents
              </div>
              <div className="search-wrap" style={{ marginBottom: 8 }}>
                <Search size={12} className="search-icon" />
                <input
                  className="text-in search-in"
                  placeholder="Filter agents…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{ fontSize: 11 }}
                />
                {search && <button className="search-clear" onClick={() => setSearch("")}><X size={10} /></button>}
              </div>

              <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
                {/* Special nodes */}
                <DraggableNode
                  label="Start"
                  icon={<Play size={12} style={{ color: "#5fe3a1" }} />}
                  color="#5fe3a1"
                  nodeData={{ kind: "start", label: "Start", prompt: "" }}
                />
                <DraggableNode
                  label="Note"
                  icon={<StickyNote size={12} style={{ color: "#c8b878" }} />}
                  color="#5a5230"
                  nodeData={{ kind: "note", label: "Note", noteText: "" }}
                />
                {connectedGws.map(gw => (
                  <DraggableNode
                    key={gw.platform}
                    label={gw.label}
                    icon={<MessageSquare size={12} style={{ color: "#64c8ff" }} />}
                    color="#64c8ff"
                    nodeData={{ kind: "gateway", label: gw.label, gatewayPlatform: gw.platform }}
                  />
                ))}

                <div style={{ height: 1, background: "var(--line-faint)", margin: "4px 0" }} />

                {/* Agents grouped by division */}
                {groupedAgents.map(({ division, agents: divAgents }) => (
                  <div key={division.id}>
                    <div style={{
                      fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase",
                      color: division.color, marginBottom: 4, paddingLeft: 4,
                    }}>{division.label}</div>
                    {divAgents.map(agent => (
                      <DraggableNode
                        key={agent.id}
                        label={agent.name}
                        icon={<span style={{ fontSize: 13 }}>{agent.emoji}</span>}
                        color={agent.color}
                        nodeData={{
                          kind: "agent", label: agent.name,
                          agentId: agent.id, agentEmoji: agent.emoji,
                          agentDivision: agent.division, agentColor: agent.color,
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Main canvas area ─────────────────────────────────────────────────── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* Top toolbar */}
        <div style={{
          height: 48, borderBottom: "1px solid var(--line-soft)", display: "flex",
          alignItems: "center", gap: 10, padding: "0 14px", background: "var(--ink-900)", flexShrink: 0,
        }}>
          <button
            className="btn btn-ghost"
            onClick={() => setShowSidebar(v => !v)}
            style={{ padding: "4px 8px" }}
            title="Toggle sidebar"
          >
            <GitBranch size={14} />
          </button>

          {activeWs ? (
            editingName ? (
              <input
                className="text-in"
                value={wsName}
                autoFocus
                onChange={e => setWsName(e.target.value)}
                onBlur={() => setEditingName(false)}
                onKeyDown={e => { if (e.key === "Enter") setEditingName(false); }}
                style={{ fontSize: 14, fontWeight: 600, width: 200 }}
              />
            ) : (
              <span
                onClick={() => setEditingName(true)}
                style={{ fontSize: 14, fontWeight: 600, cursor: "text", color: "var(--paper)" }}
                title="Click to rename"
              >
                {wsName}
              </span>
            )
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 13, color: "var(--paper-faint)" }}>Select or create a workspace</span>
              <button
                onClick={() => setShowGuide(true)}
                title="How to use Swarm"
                style={{
                  background: "none", border: "none", cursor: "pointer",
                  color: "var(--paper-faint)", padding: 2, display: "flex", alignItems: "center",
                  opacity: 0.7,
                }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.opacity = "1"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.opacity = "0.7"; }}
              >
                <HelpCircle size={14} />
              </button>
            </div>
          )}

          <div style={{ flex: 1 }} />

          {/* Edge condition selector */}
          {activeWs && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
              <span style={{ color: "var(--paper-faint)" }}>New edge:</span>
              {(["always", "success", "failure"] as const).map(c => (
                <button
                  key={c}
                  onClick={() => setEdgeCondition(c)}
                  style={{
                    fontSize: 10, padding: "3px 8px", borderRadius: 8, cursor: "pointer",
                    border: `1px solid ${edgeCondition === c ? COND_COLOR[c] : "var(--line-faint)"}`,
                    background: edgeCondition === c ? COND_COLOR[c] + "22" : "transparent",
                    color: edgeCondition === c ? COND_COLOR[c] : "var(--paper-faint)",
                    fontWeight: edgeCondition === c ? 700 : 400,
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          {selectedNodeId && (
            <button className="btn btn-ghost" onClick={deleteSelectedNode} style={{ padding: "4px 8px" }} title="Delete node">
              <Trash2 size={13} style={{ color: "#ff7a6b" }} />
            </button>
          )}

          {activeWs && (
            <>
              <button
                className="btn btn-ghost"
                onClick={saveWorkspace}
                disabled={saving}
                style={{ padding: "4px 10px", fontSize: 12 }}
              >
                {saving ? <Loader2 size={13} className="spin" /> : <Save size={13} />}
                <span>{saving ? "Saving…" : "Save"}</span>
              </button>

              {runStatus === "running" ? (
                <button
                  className="btn"
                  onClick={stopRun}
                  style={{ padding: "4px 12px", fontSize: 12, background: "#ff7a6b22", border: "1px solid #ff7a6b", color: "#ff7a6b" }}
                >
                  <Square size={12} /> Stop
                </button>
              ) : (
                <button
                  className="btn btn-primary"
                  onClick={() => setShowRunDialog(true)}
                  style={{ padding: "4px 14px", fontSize: 12 }}
                >
                  <Play size={12} /> Run
                </button>
              )}
            </>
          )}
        </div>

        {/* Status bar during run */}
        {runStatus === "running" && (
          <div style={{
            height: 32, background: "#e8b04b11", borderBottom: "1px solid #e8b04b44",
            display: "flex", alignItems: "center", gap: 10, padding: "0 14px", fontSize: 12,
          }}>
            <Loader2 size={12} className="spin" style={{ color: "#e8b04b" }} />
            <span style={{ color: "#e8b04b" }}>Running swarm</span>
            <span style={{ color: "var(--paper-faint)" }}>
              {doneCount} / {totalRunnable} nodes complete · {runningCount} active
            </span>
          </div>
        )}
        {runStatus === "done" && (
          <div style={{
            height: 32, background: "#5fe3a111", borderBottom: "1px solid #5fe3a144",
            display: "flex", alignItems: "center", gap: 8, padding: "0 14px", fontSize: 12,
          }}>
            <CheckCircle2 size={12} style={{ color: "#5fe3a1" }} />
            <span style={{ color: "#5fe3a1" }}>Completed — {doneCount} nodes done</span>
            <button onClick={() => setRunStatus("idle")} style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "var(--paper-faint)" }}>
              <X size={12} />
            </button>
          </div>
        )}
        {runStatus === "failed" && (
          <div style={{
            height: 32, background: "#ff7a6b11", borderBottom: "1px solid #ff7a6b44",
            display: "flex", alignItems: "center", gap: 8, padding: "0 14px", fontSize: 12,
          }}>
            <AlertCircle size={12} style={{ color: "#ff7a6b" }} />
            <span style={{ color: "#ff7a6b" }}>Run failed</span>
            <button onClick={() => setRunStatus("idle")} style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "var(--paper-faint)" }}>
              <X size={12} />
            </button>
          </div>
        )}

        {/* Canvas */}
        {activeWs ? (
          <div ref={rfWrapper} style={{ flex: 1 }} onDrop={onDrop} onDragOver={onDragOver}>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_e, n) => setSelectedNodeId(n.id)}
              onPaneClick={() => setSelectedNodeId(null)}
              onInit={(inst: any) => { rfInstance.current = inst; }}
              nodeTypes={NODE_TYPES}
              edgeTypes={EDGE_TYPES}
              defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              deleteKeyCode="Delete"
            >
              <Background color="var(--line-faint)" gap={20} />
              <Controls />
              <MiniMap
                nodeColor={(n) => {
                  const d = n.data as unknown as SwarmNodeData & { _status?: SwarmNodeStatus };
                  if (d._status === "done") return "#5fe3a1";
                  if (d._status === "failed") return "#ff7a6b";
                  if (d._status === "running") return "#e8b04b";
                  return d.agentColor ?? "#444";
                }}
              />

              {/* Selected node config panel */}
              {selectedNode && (
                <Panel position="top-right" style={{ margin: 0 }}>
                  <NodeConfigPanel
                    node={selectedNode}
                    onUpdate={(patch) => {
                      setNodes(prev => prev.map(n =>
                        n.id === selectedNode.id ? { ...n, data: { ...n.data, ...patch } } : n
                      ));
                    }}
                    onDelete={deleteSelectedNode}
                  />
                </Panel>
              )}

              {/* Empty state */}
              {nodes.length === 0 && (
                <Panel position="top-center" style={{ marginTop: 60 }}>
                  <div style={{
                    background: "var(--ink-800)", border: "1px dashed var(--line-soft)",
                    borderRadius: 12, padding: "28px 36px", textAlign: "center",
                    color: "var(--paper-faint)", fontSize: 13,
                  }}>
                    <div style={{ fontSize: 28, marginBottom: 10 }}>🕸️</div>
                    <div style={{ fontWeight: 600, marginBottom: 6 }}>Empty canvas</div>
                    <div style={{ fontSize: 12 }}>Drag agents from the left panel to build your pipeline</div>
                  </div>
                </Panel>
              )}
            </ReactFlow>
          </div>
        ) : (
          <div style={{
            flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
            color: "var(--paper-faint)", flexDirection: "column", gap: 14,
          }}>
            <div style={{ fontSize: 40 }}>🕸️</div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>Visual Swarm Canvas</div>
            <div style={{ fontSize: 13 }}>Create a workspace to start building agent pipelines</div>
            <button className="btn btn-primary" onClick={createWorkspace}>
              <Plus size={14} /> New workspace
            </button>
          </div>
        )}
      </div>

      {/* ── Swarm Guide modal ──────────────────────────────────────────────────── */}
      {showGuide && (
        <div
          style={{
            position: "fixed", inset: 0, background: "#00000099", zIndex: 1000,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
          onClick={() => setShowGuide(false)}
        >
          <div
            style={{
              background: "var(--ink-800)", border: "1px solid var(--line-soft)",
              borderRadius: 14, width: 560, maxHeight: "80vh", overflowY: "auto",
              boxShadow: "0 24px 64px #00000066",
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{
              padding: "18px 22px 14px", borderBottom: "1px solid var(--line-faint)",
              display: "flex", alignItems: "center", justifyContent: "space-between",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 22 }}>🕸️</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>Swarm Canvas Guide</div>
                  <div style={{ fontSize: 12, color: "var(--paper-faint)" }}>Build and run multi-agent pipelines</div>
                </div>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--paper-faint)", padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Content */}
            <div style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 20 }}>
              <GuideSection icon="🗂️" title="Workspaces">
                A <strong>workspace</strong> is a saved canvas that holds your agent pipeline. You can have multiple workspaces for different projects or workflows. Click <em>New</em> in the left panel to create one, or click any existing workspace to load it onto the canvas.
              </GuideSection>

              <GuideSection icon="🤖" title="AI Agents">
                Agents are the workers in your pipeline. Each agent has a role (e.g. Researcher, Writer, Analyst) and belongs to a division. Drag any agent from the left panel onto the canvas to add it as a node. Agents receive input from upstream nodes, run their task using the Claude API, and pass their output forward.
              </GuideSection>

              <GuideSection icon="▶️" title="Start Node">
                Every pipeline needs a <strong>Start</strong> node — drag it from the palette to the canvas. It holds the initial goal or prompt for the swarm. You can set a default prompt directly on the node (click it to open the config panel), or leave it empty and enter the goal at run time.
              </GuideSection>

              <GuideSection icon="🔗" title="Connecting Nodes (Edges)">
                <p>Hover over a node to see its <strong>handles</strong> (small circles on the sides). Drag from a handle to another node to create a connection edge.</p>
                <p style={{ marginTop: 6 }}>Agent nodes have two output handles:</p>
                <ul style={{ paddingLeft: 16, marginTop: 4, display: "flex", flexDirection: "column", gap: 3 }}>
                  <li><span style={{ color: "#5fe3a1", fontWeight: 600 }}>✓ Success</span> — taken when the agent completes without error</li>
                  <li><span style={{ color: "#ff7a6b", fontWeight: 600 }}>✗ Failure</span> — taken if the agent fails or is skipped</li>
                </ul>
                <p style={{ marginTop: 6 }}>Use the <strong>New edge</strong> selector in the toolbar to set whether a new connection fires <em>always</em>, only on <em>success</em>, or only on <em>failure</em> before you draw it.</p>
              </GuideSection>

              <GuideSection icon="📡" title="Gateway Nodes">
                <strong>Gateways</strong> are external output channels (Telegram, Slack, Discord, SMS…). If you have a gateway connected in Settings → Gateways, it appears in the palette. Drop it at the end of a pipeline to deliver the final result to that platform.
              </GuideSection>

              <GuideSection icon="📝" title="Note Nodes">
                <strong>Notes</strong> are non-executable sticky annotations — use them to document your pipeline, label branches, or leave instructions for collaborators. They don't affect execution.
              </GuideSection>

              <GuideSection icon="🚀" title="Running a Swarm">
                <ol style={{ paddingLeft: 16, display: "flex", flexDirection: "column", gap: 4 }}>
                  <li>Build your pipeline and click <strong>Save</strong>.</li>
                  <li>Click <strong>Run</strong> — a dialog asks for the initial goal (you can override the Start node prompt here).</li>
                  <li>Watch nodes light up in real time: <span style={{ color: "#e8b04b" }}>amber = running</span>, <span style={{ color: "#5fe3a1" }}>green = done</span>, <span style={{ color: "#ff7a6b" }}>red = failed</span>.</li>
                  <li>Click any completed agent node to expand its output inline.</li>
                  <li>Hit <strong>Stop</strong> at any time to abort the run.</li>
                </ol>
              </GuideSection>

              <GuideSection icon="💡" title="Tips">
                <ul style={{ paddingLeft: 16, display: "flex", flexDirection: "column", gap: 4 }}>
                  <li>Click a node on the canvas to open its <strong>config panel</strong> on the right — set prompts, view outputs, or delete the node.</li>
                  <li>Press <kbd style={{ background: "var(--ink-700)", border: "1px solid var(--line-soft)", borderRadius: 4, padding: "1px 5px", fontSize: 11 }}>Delete</kbd> with a node selected to remove it from the canvas.</li>
                  <li>Use the <strong>MiniMap</strong> (bottom-right) to navigate large canvases.</li>
                  <li>Rename a workspace by clicking its name in the toolbar.</li>
                  <li>Pipelines can branch — multiple agents can receive output from the same upstream node simultaneously.</li>
                </ul>
              </GuideSection>
            </div>
          </div>
        </div>
      )}

      {/* ── Run dialog ─────────────────────────────────────────────────────────── */}
      {showRunDialog && (
        <div style={{
          position: "fixed", inset: 0, background: "#00000088", zIndex: 1000,
          display: "flex", alignItems: "center", justifyContent: "center",
        }} onClick={() => setShowRunDialog(false)}>
          <div
            style={{
              background: "var(--ink-800)", border: "1px solid var(--line-soft)",
              borderRadius: 12, padding: 24, width: 420,
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Run workspace</div>
            <div style={{ fontSize: 13, color: "var(--paper-faint)", marginBottom: 14 }}>
              Provide the initial goal. Start nodes with a prompt already set will use their own.
            </div>
            <textarea
              className="text-in"
              placeholder="What should the swarm accomplish?"
              value={runPrompt}
              onChange={e => setRunPrompt(e.target.value)}
              rows={3}
              style={{ width: "100%", resize: "vertical", fontSize: 13, marginBottom: 14 }}
              autoFocus
            />
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button className="btn btn-ghost" onClick={() => setShowRunDialog(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={() => startRun(runPrompt)}>
                <Play size={13} /> Run swarm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Guide section helper ──────────────────────────────────────────────────────
function GuideSection({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 16 }}>{icon}</span>
        <span style={{ fontWeight: 700, fontSize: 13 }}>{title}</span>
      </div>
      <div style={{ fontSize: 12, color: "var(--paper-faint)", lineHeight: 1.65, paddingLeft: 26 }}>
        {children}
      </div>
    </div>
  );
}

// ── Draggable sidebar item ───────────────────────────────────────────────────
function DraggableNode({ label, icon, color, nodeData }: {
  label: string; icon: React.ReactNode; color: string; nodeData: SwarmNodeData;
}) {
  return (
    <div
      draggable
      onDragStart={e => {
        e.dataTransfer.setData("application/swarm-node", JSON.stringify(nodeData));
        e.dataTransfer.effectAllowed = "move";
      }}
      style={{
        display: "flex", alignItems: "center", gap: 8, padding: "6px 8px",
        borderRadius: 6, cursor: "grab", border: "1px solid var(--line-faint)",
        background: "var(--ink-800)", fontSize: 12, marginBottom: 3,
        userSelect: "none",
      }}
      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = color; }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "var(--line-faint)"; }}
    >
      <div style={{ width: 3, height: 18, background: color, borderRadius: 2, flexShrink: 0 }} />
      {icon}
      <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
    </div>
  );
}

// ── Node config panel (right side) ──────────────────────────────────────────
function NodeConfigPanel({
  node, onUpdate, onDelete,
}: {
  node: Node;
  onUpdate: (patch: Partial<SwarmNodeData>) => void;
  onDelete: () => void;
}) {
  const data = node.data as unknown as SwarmNodeData & { _status?: SwarmNodeStatus; _output?: string };
  const { kind } = data;

  return (
    <div style={{
      width: 240, background: "var(--ink-900)", border: "1px solid var(--line-soft)",
      borderRadius: 10, overflow: "hidden", fontSize: 12,
    }}>
      <div style={{
        padding: "10px 12px", borderBottom: "1px solid var(--line-faint)",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <span style={{ fontWeight: 700, fontSize: 11, letterSpacing: 0.5, textTransform: "uppercase", color: "var(--paper-faint)" }}>
          {kind} node
        </span>
        <button onClick={onDelete} style={{ background: "none", border: "none", cursor: "pointer", color: "#ff7a6b", padding: 0 }}>
          <Trash2 size={12} />
        </button>
      </div>

      <div style={{ padding: "12px" }}>
        {kind === "start" && (
          <>
            <label style={{ fontSize: 10, color: "var(--paper-faint)", display: "block", marginBottom: 4 }}>INITIAL PROMPT</label>
            <textarea
              className="text-in"
              value={data.prompt ?? ""}
              onChange={e => onUpdate({ prompt: e.target.value })}
              placeholder="What should the pipeline accomplish?"
              rows={4}
              style={{ width: "100%", resize: "vertical", fontSize: 11 }}
            />
          </>
        )}

        {kind === "agent" && (
          <>
            <div style={{ fontSize: 20, marginBottom: 6 }}>{data.agentEmoji}</div>
            <div style={{ fontWeight: 600 }}>{data.label}</div>
            <div style={{ color: "var(--paper-faint)", fontSize: 11, marginTop: 2, textTransform: "capitalize" }}>{data.agentDivision}</div>
            {data._output && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 10, color: "var(--paper-faint)", marginBottom: 4 }}>OUTPUT</div>
                <div style={{
                  background: "var(--ink-800)", borderRadius: 5, padding: "6px 8px",
                  fontSize: 10, maxHeight: 160, overflowY: "auto", whiteSpace: "pre-wrap", lineHeight: 1.5,
                }}>{data._output.slice(0, 800)}{data._output.length > 800 ? "…" : ""}</div>
              </div>
            )}
          </>
        )}

        {kind === "gateway" && (
          <>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{data.label}</div>
            <div style={{ color: "var(--paper-faint)", fontSize: 11 }}>Platform: {data.gatewayPlatform}</div>
            <div style={{ fontSize: 11, color: "var(--paper-faint)", marginTop: 8 }}>
              Routes the incoming text to this gateway on execution.
            </div>
          </>
        )}

        {kind === "note" && (
          <>
            <label style={{ fontSize: 10, color: "var(--paper-faint)", display: "block", marginBottom: 4 }}>NOTE TEXT</label>
            <textarea
              className="text-in"
              value={data.noteText ?? ""}
              onChange={e => onUpdate({ noteText: e.target.value })}
              placeholder="Annotation…"
              rows={4}
              style={{ width: "100%", resize: "vertical", fontSize: 11 }}
            />
          </>
        )}
      </div>
    </div>
  );
}

export default SwarmCanvasView;
