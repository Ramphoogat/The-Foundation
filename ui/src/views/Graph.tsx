import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Share2, ZoomIn, ZoomOut, Maximize, X } from "lucide-react";
import type { Task } from "@founder/shared";
import type { Runtime } from "../App";
import { Markdown } from "../markdown";

// Interactive collaboration graph. Pan the canvas, zoom with the wheel or buttons, drag agent
// boxes around, and click a node to inspect what that agent is doing — live output while it
// works, or its delivered artifact when done.

const COL_W = 250;
const ROW_H = 116;
const NODE_W = 196;
const NODE_H = 76;

const STATUS_COLOR: Record<string, string> = {
  done: "#e8b04b",
  running: "#5fe3a1",
  ready: "#b69cff",
  todo: "#9aa0ab",
  triage: "#5d636e",
  blocked: "#ff7a6b",
  failed: "#ff7a6b",
};

interface XY { x: number; y: number; }

export function GraphView({ rt }: { rt: Runtime }) {
  const { snap, liveTask, deltas } = rt;
  const tasks = snap?.tasks ?? [];

  const base = useMemo(() => computeLayout(tasks), [tasks]);
  const [pos, setPos] = useState<Record<string, XY>>({});
  const [view, setView] = useState({ scale: 1, tx: 40, ty: 24 });
  const [selected, setSelected] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Reset custom positions when the mission changes.
  useEffect(() => { setPos({}); setSelected(null); }, [snap?.mission.id]);

  const drag = useRef<{ id: string | null; startX: number; startY: number; moved: boolean; orig: XY } | null>(null);
  const pan = useRef<{ startX: number; startY: number; tx: number; ty: number } | null>(null);

  if (!snap) return <Empty title="No mission selected" body="Open or launch a mission to watch its agents collaborate as a live, interactive graph." />;
  if (tasks.length === 0) return <Empty title="Planning…" body="The crew and task graph will appear here in a moment." />;

  const nodeAt = (id: string): XY => pos[id] ?? base.pos.get(id) ?? { x: 0, y: 0 };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = wrapRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setView((v) => {
      const scale = Math.min(2.4, Math.max(0.3, v.scale * factor));
      // zoom around cursor
      const k = scale / v.scale;
      return { scale, tx: mx - (mx - v.tx) * k, ty: my - (my - v.ty) * k };
    });
  };

  const onNodeDown = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { id, startX: e.clientX, startY: e.clientY, moved: false, orig: nodeAt(id) };
  };
  const onBgDown = (e: React.PointerEvent) => {
    pan.current = { startX: e.clientX, startY: e.clientY, tx: view.tx, ty: view.ty };
  };
  const onMove = (e: React.PointerEvent) => {
    if (drag.current?.id) {
      const dx = (e.clientX - drag.current.startX) / view.scale;
      const dy = (e.clientY - drag.current.startY) / view.scale;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true;
      const id = drag.current.id;
      setPos((p) => ({ ...p, [id]: { x: drag.current!.orig.x + dx, y: drag.current!.orig.y + dy } }));
    } else if (pan.current) {
      setView((v) => ({ ...v, tx: pan.current!.tx + (e.clientX - pan.current!.startX), ty: pan.current!.ty + (e.clientY - pan.current!.startY) }));
    }
  };
  const onUp = (_e: React.PointerEvent) => {
    if (drag.current && !drag.current.moved && drag.current.id) setSelected(drag.current.id);
    drag.current = null;
    pan.current = null;
  };

  const fit = () => setView({ scale: 1, tx: 40, ty: 24 });
  const zoom = (f: number) => setView((v) => ({ ...v, scale: Math.min(2.4, Math.max(0.3, v.scale * f)) }));

  const center = (n: XY) => ({ x: n.x + NODE_W / 2, y: n.y + NODE_H / 2 });
  const selTask = tasks.find((t) => t.id === selected) ?? null;

  return (
    <div className="page">
      <header className="page-head">
        <h2><Share2 size={18} /> Collaboration Graph</h2>
        <p>Drag boxes, scroll to zoom, click an agent to see what it's working on.</p>
      </header>
      <div className="graph-stage">
        <div
          className="graph-canvas"
          ref={wrapRef}
          onWheel={onWheel}
          onPointerDown={onBgDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerLeave={onUp}
        >
          <svg width="100%" height="100%">
            <defs>
              <marker id="arrow" markerWidth="9" markerHeight="9" refX="7" refY="3" orient="auto">
                <path d="M0,0 L7,3 L0,6 Z" fill="#3a4150" />
              </marker>
              <marker id="arrow-live" markerWidth="9" markerHeight="9" refX="7" refY="3" orient="auto">
                <path d="M0,0 L7,3 L0,6 Z" fill="#5fe3a1" />
              </marker>
            </defs>
            <g transform={`translate(${view.tx},${view.ty}) scale(${view.scale})`}>
              {tasks.map((t) =>
                t.dependsOn.map((dep) => {
                  if (!base.pos.has(dep)) return null;
                  const a = center(nodeAt(dep));
                  const b = center(nodeAt(t.id));
                  const live = t.id === liveTask || t.status === "running";
                  const mx = (a.x + b.x) / 2;
                  return (
                    <path
                      key={`${dep}->${t.id}`}
                      d={`M ${a.x + NODE_W / 2} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x - NODE_W / 2} ${b.y}`}
                      fill="none"
                      stroke={live ? "#5fe3a1" : "#2c3240"}
                      strokeWidth={live ? 2 : 1.4}
                      markerEnd={live ? "url(#arrow-live)" : "url(#arrow)"}
                      opacity={live ? 0.9 : 0.6}
                    />
                  );
                }),
              )}
              {tasks.map((t) => {
                const p = nodeAt(t.id);
                const live = t.id === liveTask || t.status === "running";
                const color = STATUS_COLOR[t.status] ?? "#9aa0ab";
                const sel = t.id === selected;
                return (
                  <g
                    key={t.id}
                    transform={`translate(${p.x},${p.y})`}
                    className={live ? "gnode live" : "gnode"}
                    style={{ cursor: "grab" }}
                    onPointerDown={(e) => onNodeDown(e, t.id)}
                  >
                    <rect width={NODE_W} height={NODE_H} rx={12} className="gnode-box" style={{ stroke: color, strokeWidth: sel ? 2.4 : 1.4 }} />
                    <text x={16} y={30} className="gnode-emoji">{t.emoji}</text>
                    <text x={44} y={27} className="gnode-name">{trim(t.agentName, 17)}</text>
                    <text x={44} y={44} className="gnode-task">{trim(t.title, 21)}</text>
                    <text x={16} y={63} className="gnode-meta" style={{ fill: color }}>
                      {t.status}{t.costUsd > 0 ? ` · $${t.costUsd.toFixed(3)}` : ""}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          <div className="graph-controls">
            <button className="icon-btn" onClick={() => zoom(1.15)} title="Zoom in"><ZoomIn size={15} /></button>
            <button className="icon-btn" onClick={() => zoom(0.87)} title="Zoom out"><ZoomOut size={15} /></button>
            <button className="icon-btn" onClick={fit} title="Reset"><Maximize size={15} /></button>
            <span className="graph-zoom">{Math.round(view.scale * 100)}%</span>
          </div>
        </div>

        {selTask && (
          <InspectPanel
            task={selTask}
            live={selTask.id === liveTask}
            liveText={deltas[selTask.id]}
            artifact={snap.artifacts.find((a) => a.taskId === selTask.id)?.content}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
    </div>
  );
}

function InspectPanel({
  task,
  live,
  liveText,
  artifact,
  onClose,
}: {
  task: Task;
  live: boolean;
  liveText?: string;
  artifact?: string;
  onClose: () => void;
}) {
  return (
    <aside className="inspect">
      <div className="inspect-head">
        <div>
          <div className="inspect-agent">{task.emoji} {task.agentName}</div>
          <div className="inspect-title">{task.title}</div>
        </div>
        <button className="icon-btn" onClick={onClose} title="Close"><X size={15} /></button>
      </div>
      <div className="inspect-meta">
        <span className={`status-pill ${task.status}`}>{task.status}</span>
        {task.model && <span className="chip">{task.model}</span>}
        {task.costUsd > 0 && <span className="chip tcost">${task.costUsd.toFixed(3)}</span>}
        {task.tokensOut > 0 && <span className="chip">{task.tokensOut} tok</span>}
      </div>
      <div className="inspect-section">Brief</div>
      <p className="inspect-brief">{task.brief}</p>
      <div className="inspect-section">{live ? "Working… (live)" : artifact ? "Deliverable" : "Output"}</div>
      <div className="inspect-output">
        {live && liveText ? (
          <>{liveText}<span className="caret" /></>
        ) : artifact ? (
          <Markdown text={artifact} />
        ) : (
          <span className="muted">No output yet.</span>
        )}
      </div>
    </aside>
  );
}

function computeLayout(tasks: Task[]) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const memo = new Map<string, number>();
  const depth = (id: string, seen = new Set<string>()): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const deps = (byId.get(id)?.dependsOn ?? []).filter((d) => byId.has(d));
    const d = deps.length === 0 ? 0 : 1 + Math.max(...deps.map((x) => depth(x, seen)));
    memo.set(id, d);
    return d;
  };
  const cols = new Map<number, Task[]>();
  for (const t of tasks) {
    const d = depth(t.id);
    (cols.get(d) ?? cols.set(d, []).get(d)!).push(t);
  }
  const pos = new Map<string, XY>();
  for (const [d, list] of cols) {
    list.sort((a, b) => a.order - b.order);
    list.forEach((t, i) => pos.set(t.id, { x: d * COL_W, y: i * ROW_H }));
  }
  return { pos };
}

const trim = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="page">
      <div className="view-empty">
        <div className="glyph">⟁</div>
        <h2>{title}</h2>
        <p>{body}</p>
      </div>
    </div>
  );
}
