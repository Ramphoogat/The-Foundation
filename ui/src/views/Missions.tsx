import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Send,
  Loader2,
  FileText,
  Activity,
  CircleDollarSign,
  ChevronDown,
  ChevronRight,
  Workflow,
  AlertTriangle,
  Trash2,
  Layers,
  Plus,
  X,
  Cpu,
  PlayCircle,
  XCircle,
  CheckCircle2,
  Clock,
  Zap,
  Users,
  RefreshCw,
  StopCircle,
  BookmarkPlus,
  BookOpen,
  Rocket,
  Download,
  Paperclip,
  Search,
} from "lucide-react";
import type { ApprovalRequest, Artifact, FounderEvent, Mission, MissionTemplate, ModelInfo, PendingPlanTask, Task } from "@founder/shared";
import { api } from "../api";
import type { MissionSnapshot } from "../api";
import type { Runtime } from "../App";
import { Markdown } from "../markdown";

const SEEDS = [
  "Design and build a landing page for a specialty coffee subscription startup",
  "Plan a 30-day launch marketing campaign for a productivity app",
  "Architect a secure REST API for a multi-tenant SaaS, with a threat model",
  "Create a brand identity + pitch deck outline for an eco-friendly sneaker line",
];

export function MissionsView({ rt }: { rt: Runtime }) {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [templates, setTemplates] = useState<MissionTemplate[]>([]);
  const { missions, activeId, snap, openMission, launch, launching, info, deleteMission } = rt;
  const session = rt.sessions.find((s) => s.id === rt.activeSessionId);

  const filteredMissions = search.trim()
    ? missions.filter((m) =>
        m.title.toLowerCase().includes(search.toLowerCase()) ||
        m.desire.toLowerCase().includes(search.toLowerCase())
      )
    : missions;

  const loadTemplates = useCallback(() => {
    api.templates().then(setTemplates).catch(() => {});
  }, []);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  const remove = (e: React.MouseEvent, id: string, title: string) => {
    e.stopPropagation();
    if (confirm(`Delete mission "${title}"? This removes its tasks and deliverables.`)) deleteMission(id);
  };

  const launchFromTemplate = useCallback(async (template: MissionTemplate) => {
    try {
      const m = await api.createMission(template.description, rt.activeSessionId, undefined, template.id);
      openMission(m.id);
    } catch (err) {
      alert((err as Error).message);
    }
  }, [rt.activeSessionId, openMission]);

  const deleteTemplate = useCallback(async (id: string) => {
    await api.deleteTemplate(id);
    loadTemplates();
  }, [loadTemplates]);

  const saveTemplate = useCallback(async (missionId: string, name: string) => {
    await api.saveAsTemplate(missionId, name);
    loadTemplates();
  }, [loadTemplates]);

  return (
    <div className="deck deck-missions">
      <aside className="col">
        <button className="session-chip" onClick={() => rt.goSection("sessions")} title="Switch workspace">
          <Layers size={13} /> {session?.name ?? "My Agency"}
        </button>
        <div className="shead">
          <span>Missions</span>
          {info && !info.configured && (
            <span className="status-pill failed" title="No provider configured">setup</span>
          )}
        </div>
        <div className="mission-search-wrap">
          <Search size={12} className="mission-search-icon" />
          <input
            className="mission-search"
            placeholder="Search missions…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button className="mission-search-clear" onClick={() => setSearch("")}><X size={11} /></button>
          )}
        </div>
        <div className="col-scroll">
          {filteredMissions.length === 0 && (
            <p style={{ color: "var(--paper-faint)", fontSize: 12, padding: "4px 20px" }}>
              {search ? `No missions matching "${search}".` : "No missions yet. Tell your agency what to build."}
            </p>
          )}
          {filteredMissions.map((m) => (
            <div
              key={m.id}
              className={`mission-item ${m.id === activeId ? "active" : ""}`}
              onClick={() => openMission(m.id)}
            >
              <button className="mission-del" title="Delete mission" onClick={(e) => remove(e, m.id, m.title)}>
                <Trash2 size={13} />
              </button>
              <div className="mtitle">{m.title}</div>
              <div className="mmeta">
                <span className={`status-pill ${m.status}`}>{m.status}</span>
                <span>${m.spentUsd.toFixed(3)}</span>
              </div>
            </div>
          ))}
          {templates.length > 0 && (
            <>
              <div className="shead" style={{ marginTop: 8 }}>
                <span><BookOpen size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />Templates</span>
              </div>
              {templates.map((t) => (
                <div key={t.id} className="template-item">
                  <div className="template-name">{t.name}</div>
                  <div className="template-desc">{t.description.slice(0, 80)}{t.description.length > 80 ? "…" : ""}</div>
                  <div className="template-actions">
                    <button className="btn btn-ghost sm" onClick={() => launchFromTemplate(t)} title="Launch this template">
                      <Rocket size={11} /> Launch
                    </button>
                    <button
                      className="btn btn-ghost sm"
                      onClick={() => {
                        if (confirm(`Delete template "${t.name}"?`)) deleteTemplate(t.id);
                      }}
                      title="Delete template"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </aside>

      <main className="col">
        <div className="col-scroll stage">
          {!snap
            ? <Hero configured={!!info?.configured} onSeed={launch} />
            : <MissionView snap={snap} liveTask={rt.liveTask} deltas={rt.deltas} onRefresh={() => openMission(snap.mission.id)} onSaveTemplate={saveTemplate} />}
        </div>
        {/* The console is ALWAYS visible — on first open and while agents work. */}
        <div className="stage-footer">
          <Console draft={draft} setDraft={setDraft} launching={launching} onLaunch={launch} />
        </div>
      </main>

      <Rail snap={snap} feed={rt.feed} deltas={rt.deltas} liveTask={rt.liveTask} />
    </div>
  );
}

function Hero({ configured, onSeed }: { configured: boolean; onSeed: (d: string) => void }) {
  return (
    <div className="stage-empty">
      <div className="glyph">✦</div>
      <h2>What shall we build today?</h2>
      <p>
        Describe what you want in the console below. Your Chief of Staff assembles a crew from
        200+ specialist agents, decomposes the work into a task graph, and they build it in
        harmony — one hand-off at a time, live.
      </p>
      {!configured && (
        <div className="banner">
          <AlertTriangle size={14} /> No model provider configured — add an API key in Settings to
          dispatch a crew.
        </div>
      )}
      <div className="seed-row">
        {SEEDS.map((s) => (
          <button key={s} className="seed" onClick={() => onSeed(s)}>{s}</button>
        ))}
      </div>
    </div>
  );
}

interface Attachment { name: string; content: string; }

function Console({
  draft,
  setDraft,
  launching,
  onLaunch,
}: {
  draft: string;
  setDraft: (s: string) => void;
  launching: boolean;
  onLaunch: (d: string, model?: string) => void;
}) {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const pickerRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.settings().then((b) => setModels(b.models)).catch(() => {});
  }, []);

  // Close picker when clicking outside
  useEffect(() => {
    if (!pickerOpen) return;
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [pickerOpen]);

  const handleFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = (e.target?.result as string) ?? "";
        setAttachments((a) => [...a, { name: file.name, content }]);
      };
      reader.readAsText(file);
    });
  };

  const submit = () => {
    let desire = draft;
    if (attachments.length > 0) {
      const appendix = attachments
        .map((a) => `\n\n--- Attached file: ${a.name} ---\n${a.content.slice(0, 20_000)}\n--- End: ${a.name} ---`)
        .join("");
      desire = draft + appendix;
    }
    onLaunch(desire, selectedModel ?? undefined);
    setAttachments([]);
  };

  // Group models by provider
  const grouped = models.reduce<Record<string, ModelInfo[]>>((acc, m) => {
    const key = m.provider;
    if (!acc[key]) acc[key] = [];
    acc[key].push(m);
    return acc;
  }, {});

  const selectedInfo = selectedModel ? models.find((m) => m.id === selectedModel) : null;

  return (
    <div style={{ display: "flex", justifyContent: "center" }}>
      <div className="console">
        <textarea
          rows={2}
          value={draft}
          placeholder="Describe what you want built… e.g. a launch-ready landing page for a coffee startup, with copy, a design system, and a QA pass."
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          }}
        />
        {attachments.length > 0 && (
          <div className="attach-chips">
            {attachments.map((a, i) => (
              <span key={i} className="attach-chip">
                <Paperclip size={10} /> {a.name}
                <button onClick={() => setAttachments((arr) => arr.filter((_, j) => j !== i))} type="button"><X size={9} /></button>
              </span>
            ))}
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".txt,.md,.json,.csv,.js,.ts,.tsx,.jsx,.py,.html,.css,.xml,.yaml,.yml,.sh,.env,.toml,.sql,.log,text/*"
          style={{ display: "none" }}
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className="console-bar">
          <button
            className="btn btn-ghost sm"
            type="button"
            title="Attach text files — content injected into mission context"
            onClick={() => fileRef.current?.click()}
          >
            <Paperclip size={13} />
          </button>
          <span className="console-hint">⌘/Ctrl + ↵ to dispatch</span>
          <div className="model-pick-wrap" ref={pickerRef}>
            <button
              className={`model-pick-btn ${selectedInfo ? "has-model" : ""}`}
              title={selectedInfo ? `Model: ${selectedInfo.label}` : "Pick a model for this dispatch"}
              onClick={() => setPickerOpen((o) => !o)}
              type="button"
            >
              {selectedInfo ? (
                <>
                  <Cpu size={12} />
                  <span className="mpb-label">{selectedInfo.label}</span>
                </>
              ) : (
                <Plus size={14} />
              )}
            </button>
            {selectedInfo && (
              <button
                className="model-pick-clear"
                title="Clear model override"
                onClick={() => setSelectedModel(null)}
                type="button"
              >
                <X size={11} />
              </button>
            )}
            {pickerOpen && (
              <div className="model-picker-pop">
                <div className="mpp-head"><Cpu size={12} /> Route mission through</div>
                {Object.entries(grouped).map(([provider, ms]) => (
                  <div key={provider} className="mpp-group">
                    <div className="mpp-group-label">{provider}</div>
                    {ms.map((m) => (
                      <button
                        key={m.id}
                        className={`mpp-item ${selectedModel === m.id ? "selected" : ""}`}
                        onClick={() => { setSelectedModel(m.id); setPickerOpen(false); }}
                        type="button"
                      >
                        <span className="mpp-name">{m.label}</span>
                        {m.priceInPerM > 0 && (
                          <span className="mpp-cost">${(m.priceInPerM / 1000).toFixed(3)}/1k</span>
                        )}
                      </button>
                    ))}
                  </div>
                ))}
                {Object.keys(grouped).length === 0 && (
                  <p className="mpp-empty">Configure providers in Settings to see models here.</p>
                )}
              </div>
            )}
          </div>
          <button className="btn btn-primary" disabled={launching || (!draft.trim() && attachments.length === 0)} onClick={submit}>
            {launching ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
            Dispatch crew
          </button>
        </div>
      </div>
    </div>
  );
}

function MissionView({
  snap,
  liveTask,
  deltas,
  onRefresh,
  onSaveTemplate,
}: {
  snap: MissionSnapshot;
  liveTask: string | null;
  deltas: Record<string, string>;
  onRefresh: () => void;
  onSaveTemplate: (missionId: string, name: string) => Promise<void>;
}) {
  const { mission, tasks, artifacts } = snap;
  const artifactByTask = new Map(artifacts.map((a) => [a.taskId, a]));
  const [approving, setApproving] = useState(false);

  const handleRetry = useCallback(async (taskId: string) => {
    await api.retryTask(taskId);
    onRefresh();
  }, [onRefresh]);

  const handleAbort = useCallback(async () => {
    await api.abortMission(mission.id);
    onRefresh();
  }, [mission.id, onRefresh]);

  const approve = useCallback(async (tasks: PendingPlanTask[]) => {
    setApproving(true);
    try {
      await api.approveMission(mission.id, tasks);
      onRefresh();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setApproving(false);
    }
  }, [mission.id, onRefresh]);

  const reject = useCallback(async () => {
    if (!confirm("Reject this plan? The mission will be marked failed.")) return;
    await api.rejectMission(mission.id);
    onRefresh();
  }, [mission.id, onRefresh]);

  const statusLabel: Record<string, string> = {
    planning: "Planning…",
    awaiting_approval: "Awaiting approval",
    running: "Running",
    waiting_for_approval: "Waiting for approval",
    completed: "Completed",
    failed: "Failed",
    blocked: "Budget blocked",
    aborted: "Aborted",
  };

  // ── Running: find the live task ──
  const activeTask = tasks.find((t) => t.id === liveTask || t.status === "running");
  const doneTasks = tasks.filter((t) => t.status === "done");
  const liveText = liveTask ? (deltas[liveTask] ?? "") : "";
  const failedTasks = tasks.filter((t) => t.status === "failed");

  return (
    <div className="mission-view">
      {/* ── Header ── */}
      <div className="mhead">
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
          <h2 style={{ flex: 1, minWidth: 0 }}>{mission.title}</h2>
          <span className={`status-pill ${mission.status}`}>
            {statusLabel[mission.status] ?? mission.status}
          </span>
          {["running", "waiting_for_approval"].includes(mission.status) && (
            <button className="btn btn-ghost sm danger-btn" onClick={handleAbort} title="Stop after the current task finishes">
              <StopCircle size={13} /> Abort
            </button>
          )}
          <a
            href={api.exportMissionUrl(mission.id)}
            download
            className="btn btn-ghost sm"
            title="Download mission as markdown"
          >
            <Download size={13} /> Export
          </a>
        </div>
        <p className="mission-desire">{mission.desire}</p>
      </div>

      {snap.approvals.some((approval) => approval.status === "pending") && (
        <ToolApprovalStack
          approvals={snap.approvals.filter((approval) => approval.status === "pending")}
          onResolved={onRefresh}
        />
      )}

      {/* ── Phase: Planning ── */}
      {mission.status === "planning" && (
        <div className="phase-planning">
          <Loader2 size={18} className="spin" style={{ color: "var(--gold)" }} />
          <div>
            <div className="phase-title">Chief of Staff is reviewing your request…</div>
            <div className="phase-sub">Analyzing the mission and assembling the optimal crew.</div>
          </div>
        </div>
      )}

      {/* ── Phase: Awaiting Approval ── */}
      {mission.status === "awaiting_approval" && (
        <PlanApprovalCard
          mission={mission}
          onApprove={approve}
          onReject={reject}
          approving={approving}
        />
      )}

      {/* ── Active Step Indicator (while running) ── */}
      {mission.status === "running" && activeTask && (
        <div className="current-step">
          <span className="cs-dot" />
          <div className="cs-body">
            <div className="cs-who">
              {activeTask.emoji} <strong>{activeTask.agentName}</strong>
            </div>
            <div className="cs-what">{activeTask.title}</div>
          </div>
          <div className="cs-count">
            {doneTasks.length}/{tasks.length} done
          </div>
        </div>
      )}

      {/* ── Live token stream (center stage) ── */}
      {liveText && (
        <div className="live-stream stage-stream">
          {liveText}
          <span className="caret" />
        </div>
      )}

      {/* ── Strategy (shown after plan is accepted) ── */}
      {mission.strategy && mission.status !== "awaiting_approval" && (
        <div className="strategy">{mission.strategy}</div>
      )}

      {/* ── Crew ── */}
      {mission.crew.length > 0 && mission.status !== "awaiting_approval" && (
        <>
          <div className="shead inline">
            <span className="ico"><Users size={13} /> Crew · {mission.crew.length - 1}</span>
          </div>
          <div className="crew">
            {mission.crew.filter((c) => c.agentId !== "ceo").map((c) => (
              <div className="crew-card" key={c.agentId} title={c.rationale}>
                <span className="avatar" style={{ boxShadow: `inset 0 0 0 1px ${c.color}55` }}>
                  {c.emoji}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="cname">{c.agentName}</div>
                  <div className="cdiv" style={{ color: c.color }}>{c.division}</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ── Task Board (while running / after done) ── */}
      {tasks.length > 0 && (
        <>
          <div className="shead inline">
            <span className="ico">
              <Workflow size={13} /> Tasks · {doneTasks.length}/{tasks.length} done
            </span>
          </div>
          <TaskBoard tasks={tasks} artifactByTask={artifactByTask} liveTask={liveTask} onRetry={handleRetry} />
        </>
      )}

      {/* ── Completion Summary / Failure Diagnosis ── */}
      {mission.status === "completed" && (
        <CompletionCard mission={mission} tasks={tasks} artifacts={artifacts} onSaveTemplate={(name) => onSaveTemplate(mission.id, name)} />
      )}
      {mission.status === "failed" && (
        <FailureCard mission={mission} tasks={tasks} />
      )}
    </div>
  );
}

function ToolApprovalStack({ approvals, onResolved }: { approvals: ApprovalRequest[]; onResolved: () => void }) {
  return (
    <div className="approval-stack">
      {approvals.map((approval) => <ToolApprovalCard key={approval.id} approval={approval} onResolved={onResolved} />)}
    </div>
  );
}

function ToolApprovalCard({ approval, onResolved }: { approval: ApprovalRequest; onResolved: () => void }) {
  const [payload, setPayload] = useState(() => JSON.stringify(approval.input, null, 2));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const resolve = async (decision: "approve" | "reject") => {
    setBusy(true);
    setError("");
    try {
      const input = decision === "approve" ? JSON.parse(payload) as Record<string, unknown> : undefined;
      await api.resolveApproval(approval.id, decision, input, note);
      onResolved();
    } catch (err: any) {
      setError(err?.message ?? "Could not resolve approval.");
    } finally { setBusy(false); }
  };

  return (
    <div className="tool-approval-card">
      <div className="tool-approval-head">
        <div>
          <div className="tool-approval-kicker">WAIT_FOR_APPROVAL</div>
          <strong>{approval.agentName}</strong> requests <code>{approval.toolName}</code>
        </div>
        <span>{new Date(approval.createdAt).toLocaleTimeString()}</span>
      </div>
      <textarea className="text-in area mono" rows={Math.min(12, Math.max(5, payload.split("\n").length))} value={payload} onChange={(event) => setPayload(event.target.value)} />
      <input className="text-in" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional decision note" />
      {error && <div className="field-error">{error}</div>}
      <div className="tool-approval-actions">
        <button className="btn btn-danger sm" disabled={busy} onClick={() => resolve("reject")}><X size={12} /> Reject</button>
        <button className="btn btn-primary sm" disabled={busy} onClick={() => resolve("approve")}>
          {busy ? <Loader2 size={12} className="spin" /> : <CheckCircle2 size={12} />} Approve payload
        </button>
      </div>
    </div>
  );
}

// ── Plan Approval Card ───────────────────────────────────────────────────────

function PlanApprovalCard({
  mission,
  onApprove,
  onReject,
  approving,
}: {
  mission: Mission;
  onApprove: (tasks: PendingPlanTask[]) => void;
  onReject: () => void;
  approving: boolean;
}) {
  const originalTasks: PendingPlanTask[] = mission.pendingTasks ?? [];
  const crew = mission.crew.filter((c) => c.agentId !== "ceo");

  const [localTasks, setLocalTasks] = useState<PendingPlanTask[]>(originalTasks);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const startEdit = (t: PendingPlanTask) => {
    setEditingId(t.id);
    setEditValue(t.title);
  };

  const commitEdit = () => {
    if (!editingId) return;
    setLocalTasks((ts) =>
      ts.map((t) => t.id === editingId ? { ...t, title: editValue.trim() || t.title } : t)
    );
    setEditingId(null);
  };

  const removeTask = (id: string) => {
    setLocalTasks((ts) =>
      ts
        .filter((t) => t.id !== id)
        .map((t) => ({ ...t, dependsOn: t.dependsOn.filter((d) => d !== id) }))
    );
  };

  const removed = originalTasks.length - localTasks.length;

  return (
    <div className="plan-card">
      <div className="plan-card-head">
        <span className="plan-ready-dot" />
        <div>
          <div className="plan-card-title">Plan ready — review before execution starts</div>
          <div className="plan-card-sub">
            {removed > 0
              ? `${localTasks.length} of ${originalTasks.length} tasks · ${crew.length} specialists · ${removed} removed`
              : `${originalTasks.length} tasks · ${crew.length} specialists`}
          </div>
        </div>
      </div>

      {mission.strategy && (
        <div className="plan-strategy">{mission.strategy}</div>
      )}

      <div className="plan-tasks">
        {localTasks.map((t, i) => (
          <div key={t.id} className="plan-task-row">
            <span className="plan-task-num">{i + 1}</span>
            <span className="plan-task-emoji">{t.emoji}</span>
            <div className="plan-task-body">
              {editingId === t.id ? (
                <input
                  className="plan-task-title-input"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={commitEdit}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitEdit();
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  autoFocus
                />
              ) : (
                <div
                  className="plan-task-title plan-task-title-editable"
                  onClick={() => !approving && startEdit(t)}
                  title="Click to edit title"
                >
                  {t.title}
                </div>
              )}
              <div className="plan-task-meta">
                {t.agentName}
                {t.dependsOn.length > 0 && (
                  <span className="plan-task-dep"> · after {t.dependsOn.length} step{t.dependsOn.length > 1 ? "s" : ""}</span>
                )}
              </div>
            </div>
            <button
              className="plan-task-remove"
              onClick={() => removeTask(t.id)}
              disabled={approving}
              title="Remove this task"
            >
              <X size={12} />
            </button>
          </div>
        ))}
        {localTasks.length === 0 && (
          <p className="plan-tasks-empty">
            All tasks removed. Restore some below or reject the plan.
          </p>
        )}
      </div>

      {removed > 0 && (
        <div className="plan-removed-list">
          {originalTasks.filter((t) => !localTasks.find((lt) => lt.id === t.id)).map((t) => (
            <div key={t.id} className="plan-removed-row">
              <span className="plan-task-emoji" style={{ fontSize: 13 }}>{t.emoji}</span>
              <span className="plan-removed-title">{t.title}</span>
              <button
                className="plan-removed-restore"
                onClick={() =>
                  setLocalTasks((ts) => {
                    const idx = originalTasks.findIndex((o) => o.id === t.id);
                    const next = [...ts];
                    next.splice(idx, 0, t);
                    return next;
                  })
                }
                disabled={approving}
              >
                Restore
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="plan-actions">
        <button
          className="btn btn-primary"
          onClick={() => onApprove(localTasks)}
          disabled={approving || localTasks.length === 0}
        >
          {approving
            ? <><Loader2 size={14} className="spin" /> Dispatching…</>
            : <><PlayCircle size={14} /> Approve &amp; Execute</>}
        </button>
        <button className="btn btn-ghost" onClick={onReject} disabled={approving}>
          <XCircle size={14} /> Reject plan
        </button>
      </div>
    </div>
  );
}

// ── Task Board ───────────────────────────────────────────────────────────────

function TaskBoard({
  tasks,
  artifactByTask,
  liveTask,
  onRetry,
}: {
  tasks: Task[];
  artifactByTask: Map<string, Artifact>;
  liveTask: string | null;
  onRetry: (taskId: string) => void;
}) {
  const todo = tasks.filter((t) => ["triage", "todo", "ready"].includes(t.status));
  const running = tasks.filter((t) => t.status === "running");
  const done = tasks.filter((t) => t.status === "done" || t.status === "failed" || t.status === "blocked");

  return (
    <div className="task-board">
      <Column label="To do" count={todo.length} tasks={todo} artifactByTask={artifactByTask} liveTask={liveTask} onRetry={onRetry} />
      <Column label="In progress" count={running.length} accent tasks={running} artifactByTask={artifactByTask} liveTask={liveTask} onRetry={onRetry} />
      <Column label="Done" count={done.length} tasks={done} artifactByTask={artifactByTask} liveTask={liveTask} onRetry={onRetry} />
    </div>
  );
}

function Column({
  label,
  count,
  accent,
  tasks,
  artifactByTask,
  liveTask,
  onRetry,
}: {
  label: string;
  count: number;
  accent?: boolean;
  tasks: Task[];
  artifactByTask: Map<string, Artifact>;
  liveTask: string | null;
  onRetry: (taskId: string) => void;
}) {
  return (
    <div className="tb-col">
      <div className={`tb-col-head ${accent ? "accent" : ""}`}>
        {label}
        {count > 0 && <span className="tb-count">{count}</span>}
        {accent && count > 0 && <span className="tb-pulse" />}
      </div>
      <div className="tb-tasks">
        {tasks.length === 0 && <div className="tb-empty">—</div>}
        {tasks.map((t) => (
          <TaskRow
            key={t.id}
            task={t}
            artifact={artifactByTask.get(t.id)}
            live={t.id === liveTask}
            onRetry={onRetry}
          />
        ))}
      </div>
    </div>
  );
}

// ── Completion Card ──────────────────────────────────────────────────────────

function CompletionCard({
  mission,
  tasks,
  artifacts,
  onSaveTemplate,
}: {
  mission: Mission;
  tasks: Task[];
  artifacts: Artifact[];
  onSaveTemplate: (name: string) => Promise<void>;
}) {
  const ok = mission.status === "completed";
  const elapsed =
    mission.finishedAt
      ? formatElapsed(mission.finishedAt - mission.createdAt)
      : null;
  const crewSize = mission.crew.filter((c) => c.agentId !== "ceo").length;
  const [showSave, setShowSave] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveTemplate(templateName.trim() || mission.title);
      setSaved(true);
      setShowSave(false);
      setTemplateName("");
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`completion-card ${ok ? "completed" : "failed"}`}>
      <div className="cc-head">
        {ok
          ? <CheckCircle2 size={22} style={{ color: "var(--phosphor)" }} />
          : <XCircle size={22} style={{ color: "var(--rose)" }} />}
        <div style={{ flex: 1 }}>
          <div className="cc-title">{ok ? "Mission complete" : "Mission failed"}</div>
          <div className="cc-sub">
            {ok
              ? `${artifacts.length} deliverable${artifacts.length !== 1 ? "s" : ""} shipped`
              : `${tasks.filter((t) => t.status === "failed").length} task(s) failed`}
          </div>
        </div>
        {ok && !saved && (
          <button
            className="btn btn-ghost sm"
            onClick={() => setShowSave((o) => !o)}
            title="Save this plan as a reusable template"
          >
            <BookmarkPlus size={13} /> {showSave ? "Cancel" : "Save template"}
          </button>
        )}
        {ok && saved && (
          <span className="cc-saved"><CheckCircle2 size={12} /> Saved</span>
        )}
      </div>
      {showSave && (
        <div className="cc-save-row">
          <input
            className="cc-save-input"
            placeholder={mission.title}
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") setShowSave(false); }}
            autoFocus
          />
          <button className="btn btn-primary sm" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 size={12} className="spin" /> : <BookmarkPlus size={12} />}
            Save
          </button>
        </div>
      )}
      <div className="cc-stats">
        {elapsed && (
          <div className="cc-stat">
            <Clock size={12} />
            {elapsed}
          </div>
        )}
        <div className="cc-stat">
          <Zap size={12} />
          ${mission.spentUsd.toFixed(4)}
        </div>
        <div className="cc-stat">
          <Users size={12} />
          {crewSize} agent{crewSize !== 1 ? "s" : ""}
        </div>
        <div className="cc-stat">
          <Workflow size={12} />
          {tasks.filter((t) => t.status === "done").length}/{tasks.length} tasks
        </div>
      </div>
    </div>
  );
}

function formatElapsed(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

// ── Failure Diagnosis Card ────────────────────────────────────────────────────

function diagnose(error: string): { title: string; steps: string[] } {
  const e = error.toLowerCase();
  if (e.includes("no api key") || e.includes("no key")) {
    return {
      title: "No API key configured for this provider",
      steps: [
        "Go to Settings → Providers",
        "Find the provider card (e.g. Anthropic, OpenAI)",
        "Enter your API key and click Save",
        "Then dispatch this mission again",
      ],
    };
  }
  if (e.includes("401") || e.includes("403") || e.includes("invalid") || e.includes("unauthorized") || e.includes("forbidden")) {
    return {
      title: "API key rejected by the provider",
      steps: [
        "Go to Settings → Providers",
        "Your current key may be expired or revoked",
        "Generate a new key from the provider's dashboard",
        "Paste it in and click Save, then retry",
      ],
    };
  }
  if (e.includes("402") || e.includes("credit") || e.includes("billing") || e.includes("quota")) {
    return {
      title: "Insufficient credits or quota",
      steps: [
        "Top up your account balance with the provider",
        "Or switch to a different provider in the model picker (+)",
        "Then dispatch this mission again",
      ],
    };
  }
  if (e.includes("429") || e.includes("rate limit") || e.includes("too many")) {
    return {
      title: "Rate limit hit",
      steps: [
        "Wait 30–60 seconds, then try again",
        "Or use the model picker (+) to route through a different model/provider",
      ],
    };
  }
  if (e.includes("network") || e.includes("fetch") || e.includes("econnrefused") || e.includes("enotfound") || e.includes("connect")) {
    return {
      title: "Could not reach the provider",
      steps: [
        "Check your internet connection",
        "Go to Settings → Providers and verify the Base URL is correct",
        "If using a local model (Ollama), make sure it is running",
        "Then retry",
      ],
    };
  }
  if (e.includes("404") || e.includes("not found")) {
    return {
      title: "Endpoint or model not found",
      steps: [
        "Go to Settings → Providers and check the Base URL",
        "Check that the model ID is valid for this provider",
        "Try selecting a different model with the + picker",
      ],
    };
  }
  if (e.includes("500") || e.includes("502") || e.includes("503") || e.includes("provider")) {
    return {
      title: "Provider is experiencing issues",
      steps: [
        "This is a temporary problem on the provider's side",
        "Try again in a few minutes",
        "Or switch to a different provider using the + model picker",
      ],
    };
  }
  if (e.includes("unparseable") || e.includes("invalid json") || e.includes("plan")) {
    return {
      title: "The planner returned an invalid response",
      steps: [
        "Try a stronger planner model in Settings → Models → Planner model",
        "Claude Opus 4.8 or GPT-4o are recommended for planning",
        "Then dispatch again",
      ],
    };
  }
  return {
    title: "An unexpected error occurred",
    steps: [
      "Check the Activity panel on the right for the full error log",
      "Verify your API key and Base URL in Settings → Providers",
      "Try dispatching again — transient failures often resolve on retry",
    ],
  };
}

function FailureCard({ mission, tasks }: { mission: Mission; tasks: Task[] }) {
  const [expanded, setExpanded] = useState(false);
  const rawError = mission.error ?? "";
  const { title, steps } = diagnose(rawError);
  const failedTasks = tasks.filter((t) => t.status === "failed");

  return (
    <div className="failure-card">
      <div className="fc-head">
        <XCircle size={20} style={{ color: "var(--rose)", flexShrink: 0 }} />
        <div>
          <div className="fc-title">Mission failed</div>
          <div className="fc-sub">{title}</div>
        </div>
      </div>

      <div className="fc-steps">
        <div className="fc-steps-label">How to fix</div>
        <ol className="fc-ol">
          {steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
      </div>

      {failedTasks.length > 0 && (
        <div className="fc-tasks">
          <div className="fc-steps-label">Failed tasks</div>
          {failedTasks.map((t) => (
            <div key={t.id} className="fc-task-row">
              <span>{t.emoji} {t.agentName} — {t.title}</span>
              {t.error && <span className="fc-task-err">{t.error.slice(0, 120)}</span>}
            </div>
          ))}
        </div>
      )}

      {rawError && (
        <div className="fc-raw">
          <button className="fc-raw-toggle" onClick={() => setExpanded((o) => !o)}>
            {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            Raw error
          </button>
          {expanded && <pre className="fc-raw-body">{rawError}</pre>}
        </div>
      )}
    </div>
  );
}

function TaskRow({ task, artifact, live, onRetry }: { task: Task; artifact?: Artifact; live: boolean; onRetry: (taskId: string) => void }) {
  const [open, setOpen] = useState(false);
  const canRetry = task.status === "failed" || task.status === "blocked";
  const elapsed =
    task.startedAt && task.finishedAt
      ? ((task.finishedAt - task.startedAt) / 1000).toFixed(1) + "s"
      : null;

  return (
    <div className={`task-card tc-${task.status} ${live ? "tc-live" : ""}`} onClick={() => setOpen((o) => !o)}>
      <div className="tc-row">
        <span className="tc-emoji">{live ? "⚡" : task.emoji}</span>
        <span className="tc-title">{task.title}</span>
        {task.status === "done" && <CheckCircle2 size={12} style={{ color: "var(--phosphor)", flexShrink: 0 }} />}
        {task.status === "failed" && <XCircle size={12} style={{ color: "var(--rose)", flexShrink: 0 }} />}
        {task.reviewStatus && <span className={`tc-review-badge ${task.reviewStatus}`}>reviewed</span>}
        {task.costUsd > 0 && <span className="tc-cost">${task.costUsd.toFixed(3)}</span>}
        {canRetry && (
          <button
            className="tc-retry"
            title="Retry this task"
            onClick={(e) => { e.stopPropagation(); onRetry(task.id); }}
          >
            <RefreshCw size={11} /> Retry
          </button>
        )}
      </div>
      <div className="tc-agent">{task.agentName}{elapsed ? ` · ${elapsed}` : ""}</div>
      {open && (
        <div className="tc-detail">
          <div className="tc-brief">{task.brief}</div>
          {task.reviewFeedback && (
            <div className="tc-review">
              <strong>{task.reviewerAgentName ?? "Peer reviewer"} · {task.reviewStatus}</strong>
              <div>{task.reviewFeedback}</div>
            </div>
          )}
          {task.error && <div className="tc-error">{task.error}</div>}
          {artifact && (
            <div className="tc-artifact">
              <FileText size={11} /> {artifact.title}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Rail({
  snap,
  feed,
  deltas,
  liveTask,
}: {
  snap: MissionSnapshot | null;
  feed: FounderEvent[];
  deltas: Record<string, string>;
  liveTask: string | null;
}) {
  const [tab, setTab] = useState<"activity" | "artifacts">("activity");
  const feedRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight });
  }, [feed.length]);
  useEffect(() => {
    streamRef.current?.scrollTo({ top: streamRef.current.scrollHeight });
  }, [liveTask, deltas]);

  const liveText = liveTask ? deltas[liveTask] : "";

  return (
    <aside className="col rail">
      <div className="rail-tabs">
        <div className={`rail-tab ${tab === "activity" ? "active" : ""}`} onClick={() => setTab("activity")}>
          <Activity size={11} style={{ verticalAlign: "-1px", marginRight: 5 }} /> Activity
        </div>
        <div className={`rail-tab ${tab === "artifacts" ? "active" : ""}`} onClick={() => setTab("artifacts")}>
          <FileText size={11} style={{ verticalAlign: "-1px", marginRight: 5 }} /> Deliverables
          {snap ? ` · ${snap.artifacts.length}` : ""}
        </div>
      </div>

      {snap && <BudgetMeter mission={snap.mission} />}

      {tab === "activity" ? (
        <div className="col-scroll" ref={feedRef}>
          {liveText && (
            <div className="live-stream" ref={streamRef}>
              {liveText}
              <span className="caret" />
            </div>
          )}
          <div className="feed">
            {feed.length === 0 && (
              <p style={{ color: "var(--paper-faint)", fontSize: 12, padding: "8px 18px" }}>
                Activity from your crew will stream here.
              </p>
            )}
            {feed.map((e) => (
              <div className={`feed-line kind-${kind(e)}`} key={e.id}>
                <span className="fts">{new Date(e.ts).toLocaleTimeString("en", { hour12: false })}</span>
                <span className="fmsg">{e.message}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="col-scroll" style={{ paddingTop: 12 }}>
          {!snap || snap.artifacts.length === 0 ? (
            <p style={{ color: "var(--paper-faint)", fontSize: 12, padding: "8px 18px" }}>
              Deliverables appear here as agents complete their tasks.
            </p>
          ) : (
            snap.artifacts.map((a) => <ArtifactCard key={a.id} artifact={a} />)
          )}
        </div>
      )}
    </aside>
  );
}

function kind(e: FounderEvent): string {
  if (e.type === "artifact.created") return "artifact";
  if (e.type.startsWith("task")) return "task";
  if (e.type === "mission.crew") return "crew";
  return "default";
}

function BudgetMeter({ mission }: { mission: Mission }) {
  const pct = Math.min(100, (mission.spentUsd / mission.budgetUsd) * 100);
  return (
    <div className="meter">
      <div className="meter-row">
        <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <CircleDollarSign size={12} /> Mission budget
        </span>
        <span>${mission.spentUsd.toFixed(3)} / ${mission.budgetUsd.toFixed(2)}</span>
      </div>
      <div className="meter-bar">
        <div className={`meter-fill ${pct >= 100 ? "over" : ""}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ArtifactCard({ artifact }: { artifact: Artifact }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="artifact">
      <div className="artifact-head" onClick={() => setOpen((o) => !o)}>
        <div>
          <div className="atitle">
            {artifact.title}
            {(artifact.version ?? 1) > 1 && (
              <span className="artifact-version-badge">v{artifact.version}</span>
            )}
          </div>
          <div className="ameta">
            {artifact.agentName} · {artifact.kind}
            {artifact.language ? ` · ${artifact.language}` : ""}
          </div>
        </div>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </div>
      {open && (
        <div className="artifact-body">
          <Markdown text={artifact.content} />
        </div>
      )}
    </div>
  );
}
