import { useState } from "react";
import { KanbanSquare, X } from "lucide-react";
import { KANBAN_COLUMNS, type Task, type TaskStatus } from "@founder/shared";
import type { Runtime } from "../App";
import { Markdown } from "../markdown";

// Kanban board for the active mission. Columns map to the task lifecycle; failed tasks land in
// Blocked. The board is live — cards move as the SSE stream updates status. Click a card to see
// what that agent is doing (live output or its delivered artifact).

const COL_ACCENT: Record<string, string> = {
  triage: "#5d636e",
  todo: "#9aa0ab",
  ready: "#b69cff",
  running: "#5fe3a1",
  blocked: "#ff7a6b",
  done: "#e8b04b",
};

const columnFor = (status: TaskStatus): TaskStatus => (status === "failed" ? "blocked" : status);

export function KanbanView({ rt }: { rt: Runtime }) {
  const { snap, liveTask, deltas } = rt;
  const tasks = snap?.tasks ?? [];
  const [sel, setSel] = useState<string | null>(null);

  if (!snap) {
    return (
      <div className="page">
        <div className="view-empty">
          <div className="glyph">▦</div>
          <h2>No mission selected</h2>
          <p>Open or launch a mission to see its work flow across the board.</p>
        </div>
      </div>
    );
  }

  const grouped = new Map<TaskStatus, Task[]>();
  for (const col of KANBAN_COLUMNS) grouped.set(col.id, []);
  for (const t of tasks) grouped.get(columnFor(t.status))!.push(t);

  const selTask = tasks.find((t) => t.id === sel) ?? null;

  return (
    <div className="page">
      <header className="page-head">
        <h2><KanbanSquare size={18} /> {snap.mission.title}</h2>
        <p>{tasks.length} tasks · {tasks.filter((t) => t.status === "done").length} done · ${snap.mission.spentUsd.toFixed(3)} spent · click a card to inspect</p>
      </header>
      <div className="kanban">
        {KANBAN_COLUMNS.map((col) => {
          const list = grouped.get(col.id)!;
          return (
            <div className="kcol" key={col.id}>
              <div className="kcol-head" style={{ borderColor: COL_ACCENT[col.id] }}>
                <span className="dot" style={{ color: COL_ACCENT[col.id], boxShadow: `0 0 8px ${COL_ACCENT[col.id]}` }} />
                {col.label}
                <span className="kcount">{list.length}</span>
              </div>
              <div className="kcol-body">
                {list.map((t) => (
                  <div className={`kcard ${t.status === "running" ? "live" : ""}`} key={t.id} onClick={() => setSel(t.id)}>
                    <div className="kcard-title">{t.title}</div>
                    <div className="kcard-agent">{t.emoji} {t.agentName}</div>
                    <div className="kcard-meta">
                      {t.model && <span>{t.model}</span>}
                      {t.costUsd > 0 && <span className="tcost">${t.costUsd.toFixed(3)}</span>}
                      {t.tokensOut > 0 && <span>{t.tokensOut} tok</span>}
                    </div>
                  </div>
                ))}
                {list.length === 0 && <div className="kempty">—</div>}
              </div>
            </div>
          );
        })}
      </div>

      {selTask && (
        <div className="overlay" onClick={() => setSel(null)}>
          <div className="roster" style={{ width: "min(640px, 100%)" }} onClick={(e) => e.stopPropagation()}>
            <div className="roster-head">
              <h3>{selTask.emoji} {selTask.agentName}</h3>
              <button className="icon-btn" onClick={() => setSel(null)} title="Close"><X size={16} /></button>
            </div>
            <div className="roster-body">
              <div className="inspect-meta" style={{ marginBottom: 12 }}>
                <span className={`status-pill ${selTask.status}`}>{selTask.status}</span>
                {selTask.model && <span className="chip">{selTask.model}</span>}
                {selTask.costUsd > 0 && <span className="chip tcost">${selTask.costUsd.toFixed(3)}</span>}
              </div>
              <div className="inspect-section">Task</div>
              <p className="inspect-brief">{selTask.title} — {selTask.brief}</p>
              <div className="inspect-section">{selTask.id === liveTask ? "Working… (live)" : "Output"}</div>
              <div className="inspect-output">
                {selTask.id === liveTask && deltas[selTask.id] ? (
                  <>{deltas[selTask.id]}<span className="caret" /></>
                ) : (
                  (() => {
                    const art = snap.artifacts.find((a) => a.taskId === selTask.id)?.content;
                    return art ? <Markdown text={art} /> : <span className="muted">No output yet.</span>;
                  })()
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
