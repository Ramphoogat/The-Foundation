import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard, Activity, Rocket, DollarSign, Users, Zap,
  CheckCircle2, XCircle, Clock, FileText, BarChart2,
  KeyRound, ChevronRight, X as XIcon, Sparkles,
} from "lucide-react";
import type { FounderEvent, Mission } from "@founder/shared";
import { api } from "../api";
import type { Runtime } from "../App";

const ONBOARD_KEY = "founder.onboarded";

function OnboardCard({ rt, configured, missionCount }: { rt: Runtime; configured: boolean; missionCount: number }) {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(ONBOARD_KEY) === "1");
  if (dismissed) return null;

  const dismiss = () => { localStorage.setItem(ONBOARD_KEY, "1"); setDismissed(true); };

  const steps = [
    {
      done: configured,
      icon: <KeyRound size={15} />,
      title: "Add an API key",
      desc: "Connect Anthropic, OpenAI, or any supported provider so your agents can think.",
      action: () => rt.goSection("settings"),
      actionLabel: "Open Settings →",
    },
    {
      done: missionCount > 0,
      icon: <Rocket size={15} />,
      title: "Launch your first mission",
      desc: "Describe what you want built. Your Chief of Staff assembles a crew and executes.",
      action: () => rt.goSection("missions"),
      actionLabel: "Go to Missions →",
    },
    {
      done: false,
      icon: <Users size={15} />,
      title: "Explore the Roster",
      desc: "217 specialist agents across 16 divisions. Edit personas, assign tools, build your dream team.",
      action: () => {},
      actionLabel: null,
    },
  ];
  const allDone = configured && missionCount > 0;

  return (
    <div className="onboard-card">
      <div className="onboard-head">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Sparkles size={16} style={{ color: "var(--gold)" }} />
          <span className="onboard-title">{allDone ? "You're all set — agency online." : "Get started in 3 steps"}</span>
        </div>
        <button className="icon-btn sm" onClick={dismiss} title="Dismiss"><XIcon size={14} /></button>
      </div>
      <div className="onboard-steps">
        {steps.map((s, i) => (
          <div key={i} className={`onboard-step${s.done ? " done" : ""}`}>
            <div className="onboard-step-icon" style={{ color: s.done ? "var(--phosphor)" : "var(--gold)" }}>
              {s.done ? <CheckCircle2 size={15} /> : s.icon}
            </div>
            <div className="onboard-step-body">
              <div className="onboard-step-title">{s.title}</div>
              <div className="onboard-step-desc">{s.desc}</div>
            </div>
            {s.actionLabel && !s.done && (
              <button className="onboard-step-btn" onClick={s.action}>
                {s.actionLabel} <ChevronRight size={12} />
              </button>
            )}
          </div>
        ))}
      </div>
      {allDone && (
        <div style={{ textAlign: "right", paddingTop: 4 }}>
          <button className="btn btn-ghost sm" onClick={dismiss}>Dismiss</button>
        </div>
      )}
    </div>
  );
}

type AnalyticsData = {
  totalSpend: number; missionCount: number; completedCount: number; taskCount: number;
  byAgent: Array<{ agentName: string; emoji: string; spendUsd: number; taskCount: number }>;
  byDay: Array<{ date: string; spendUsd: number; missionCount: number }>;
  byModel: Array<{ model: string; spendUsd: number; taskCount: number }>;
};

// Global SSE stream — no missionId filter, receives every event the server emits.
const ALL_TYPES = [
  "mission.created", "mission.planning", "mission.crew", "mission.status", "mission.strategy",
  "task.created", "task.status", "task.thinking", "task.tool_call", "task.cost", "artifact.created", "log",
  "approval.requested", "approval.resolved", "task.review",
];

function useGlobalFeed(onEvent: (e: FounderEvent) => void) {
  const cb = useRef(onEvent);
  cb.current = onEvent;
  useEffect(() => {
    const es = new EventSource("/api/stream");
    const handler = (ev: MessageEvent) => {
      try { cb.current(JSON.parse(ev.data)); } catch { /* ignore */ }
    };
    ALL_TYPES.forEach((t) => es.addEventListener(t, handler));
    return () => es.close();
  }, []);
}

export function DashboardView({ rt }: { rt: Runtime }) {
  const [allMissions, setAllMissions] = useState<Mission[]>([]);
  const [feed, setFeed] = useState<FounderEvent[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  const loadAll = () => api.missions().then(setAllMissions).catch(() => {});
  useEffect(() => {
    loadAll();
    api.analytics().then(setAnalytics).catch(() => {});
  }, []);

  useGlobalFeed((e) => {
    if (e.message) setFeed((f) => [...f.slice(-199), e]);
    if (e.type.startsWith("mission.") || e.type === "task.status" || e.type === "artifact.created") {
      loadAll();
      api.analytics().then(setAnalytics).catch(() => {});
    }
  });

  // Auto-scroll feed to newest
  useEffect(() => {
    const el = feedRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [feed]);

  const stats = useMemo(() => {
    const running = allMissions.filter((m) => m.status === "running" || m.status === "planning").length;
    const completed = allMissions.filter((m) => m.status === "completed").length;
    const failed = allMissions.filter((m) => m.status === "failed").length;
    const spend = allMissions.reduce((s, m) => s + (m.spentUsd ?? 0), 0);
    return { total: allMissions.length, running, completed, failed, spend };
  }, [allMissions]);

  const activeMissions = useMemo(
    () => allMissions.filter((m) => m.status === "running" || m.status === "planning"),
    [allMissions],
  );

  const recentMissions = useMemo(
    () =>
      allMissions
        .filter((m) => m.status === "completed" || m.status === "failed")
        .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))
        .slice(0, 8),
    [allMissions],
  );

  const openMission = (id: string) => {
    rt.openMission(id);
    rt.goSection("missions");
  };

  return (
    <div className="page page-scroll">
      <header className="page-head">
        <h2><LayoutDashboard size={18} /> Dashboard</h2>
        <p>Real-time overview of every mission, agent, and dollar running through your agency.</p>
      </header>

      <div className="dash-content">
      {/* ── Onboarding ────────────────────────────────────────────────── */}
      <OnboardCard rt={rt} configured={!!rt.info?.configured} missionCount={allMissions.length} />

      {/* ── Stat strip ────────────────────────────────────────────────── */}
      <div className="dash-stats">
        <StatCard
          icon={<Rocket size={18} />}
          label="Total Missions"
          value={stats.total}
          sub="all sessions"
        />
        <StatCard
          icon={<Zap size={18} />}
          label="Running Now"
          value={stats.running}
          sub={stats.running > 0 ? "crews active" : "nothing active"}
          accent={stats.running > 0 ? "green" : undefined}
        />
        <StatCard
          icon={<CheckCircle2 size={18} />}
          label="Completed"
          value={stats.completed}
          sub="successfully shipped"
        />
        <StatCard
          icon={<DollarSign size={18} />}
          value={`$${stats.spend.toFixed(3)}`}
          label="Total Spend"
          sub="tokens billed"
        />
        <StatCard
          icon={<Users size={18} />}
          value={rt.info?.agentCount ?? 0}
          label="Agents"
          sub={rt.info ? `${rt.info.divisionCount} divisions` : "loading…"}
        />
      </div>

      {/* ── Two-column body ───────────────────────────────────────────── */}
      <div className="dash-body">

        {/* Left — live feed */}
        <div className="dash-col">
          <div className="dash-section-head">
            <Activity size={13} />
            <span>Live Activity</span>
            {feed.length > 0 && <span className="dash-live-dot" />}
            {feed.length > 0 && <span className="dash-count-small">{feed.length}</span>}
          </div>
          <div className="dash-feed" ref={feedRef}>
            {feed.length === 0 ? (
              <p className="dash-empty">Waiting for activity — dispatch a mission to see your crew work in real time.</p>
            ) : (
              [...feed].reverse().map((e, i) => (
                <FeedRow key={e.id ?? i} e={e} onClick={() => openMission(e.missionId)} />
              ))
            )}
          </div>
        </div>

        {/* Right — missions */}
        <div className="dash-col dash-col-right">

          {activeMissions.length > 0 && (
            <div className="dash-panel">
              <div className="dash-section-head">
                <Zap size={13} />
                <span>Active Missions</span>
                <span className="dash-count-small" style={{ marginLeft: "auto" }}>{activeMissions.length}</span>
              </div>
              <div className="dash-mission-list">
                {activeMissions.map((m) => (
                  <ActiveCard key={m.id} m={m} onClick={() => openMission(m.id)} />
                ))}
              </div>
            </div>
          )}

          {activeMissions.length === 0 && (
            <div className="dash-panel dash-idle-panel">
              <Zap size={22} style={{ color: "var(--paper-faint)" }} />
              <span>No missions running</span>
              <button className="btn btn-primary sm" onClick={() => rt.goSection("missions")}>
                <Rocket size={13} /> Dispatch a crew
              </button>
            </div>
          )}

          {recentMissions.length > 0 && (
            <div className="dash-panel">
              <div className="dash-section-head">
                <Clock size={13} />
                <span>Recent</span>
              </div>
              <div className="dash-mission-list">
                {recentMissions.map((m) => (
                  <RecentCard key={m.id} m={m} onClick={() => openMission(m.id)} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Spend Analytics ─────────────────────────────────────────────── */}
      {analytics && (analytics.taskCount > 0 || analytics.missionCount > 0) && (
        <SpendAnalytics data={analytics} />
      )}
      </div>{/* end dash-content */}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatCard({
  icon, label, value, sub, accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub: string;
  accent?: "green";
}) {
  return (
    <div className={`dash-stat ${accent ? `dash-stat-${accent}` : ""}`}>
      <div className="dash-stat-icon">{icon}</div>
      <div className="dash-stat-value">{value}</div>
      <div className="dash-stat-label">{label}</div>
      <div className="dash-stat-sub">{sub}</div>
    </div>
  );
}

const TYPE_ICON: Record<string, string> = {
  "mission.created":  "🚀",
  "mission.planning": "🧠",
  "mission.crew":     "👥",
  "mission.status":   "📊",
  "mission.strategy": "📐",
  "task.created":     "📋",
  "task.status":      "✅",
  "task.thinking":    "💭",
  "task.tool_call":   "🔧",
  "artifact.created": "📄",
  "log":              "💬",
};

function FeedRow({ e, onClick }: { e: FounderEvent; onClick: () => void }) {
  const icon = e.emoji ?? TYPE_ICON[e.type] ?? "·";
  const isArtifact = e.type === "artifact.created";
  const isMissionStatus = e.type === "mission.status";
  const time = new Date(e.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  return (
    <div
      className={`feed-row ${isArtifact ? "feed-artifact" : ""} ${isMissionStatus ? "feed-milestone" : ""}`}
      onClick={onClick}
      title="Open mission"
    >
      <span className="feed-icon">{icon}</span>
      <div className="feed-body">
        {e.agentName && <span className="feed-agent">{e.agentName}</span>}
        <span className="feed-msg">{e.message}</span>
      </div>
      <span className="feed-time">{time}</span>
    </div>
  );
}

function ActiveCard({ m, onClick }: { m: Mission; onClick: () => void }) {
  const spent = m.spentUsd ?? 0;
  const budget = m.budgetUsd ?? 0;
  const pct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;

  return (
    <div className="dmc active" onClick={onClick}>
      <div className="dmc-head">
        <span className={`dmc-dot ${m.status}`} />
        <span className="dmc-title">{m.title}</span>
        <span className={`status-pill ${m.status}`}>{m.status}</span>
      </div>
      {m.crew.length > 0 && (
        <div className="dmc-crew">
          {m.crew.slice(0, 8).map((c) => (
            <span key={c.agentId} title={c.agentName} className="dmc-emoji">{c.emoji}</span>
          ))}
          {m.crew.length > 8 && <span className="dmc-overflow">+{m.crew.length - 8}</span>}
        </div>
      )}
      {budget > 0 && (
        <div className="dmc-budget">
          <div className="progress-bar"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
          <span className="dmc-spend">${spent.toFixed(3)} / ${budget.toFixed(2)}</span>
        </div>
      )}
    </div>
  );
}

function RecentCard({ m, onClick }: { m: Mission; onClick: () => void }) {
  const done = m.status === "completed";
  const when = m.updatedAt ?? m.createdAt;
  const ago = formatAgo(when);

  return (
    <div className={`dmc recent ${m.status}`} onClick={onClick}>
      <div className="dmc-head">
        {done
          ? <CheckCircle2 size={13} style={{ color: "var(--phosphor)", flexShrink: 0 }} />
          : <XCircle size={13} style={{ color: "var(--rose)", flexShrink: 0 }} />}
        <span className="dmc-title">{m.title}</span>
        <span className="dmc-ago">{ago}</span>
      </div>
      {m.crew.length > 0 && (
        <div className="dmc-crew">
          {m.crew.slice(0, 6).map((c) => (
            <span key={c.agentId} title={c.agentName} className="dmc-emoji">{c.emoji}</span>
          ))}
          {m.crew.length > 6 && <span className="dmc-overflow">+{m.crew.length - 6}</span>}
          {(m.spentUsd ?? 0) > 0 && (
            <span className="dmc-spend" style={{ marginLeft: "auto" }}>
              <FileText size={10} /> ${(m.spentUsd ?? 0).toFixed(3)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function SpendAnalytics({ data }: { data: AnalyticsData }) {
  const maxAgent = Math.max(...data.byAgent.map((a) => a.spendUsd), 0.0001);
  const maxDay = Math.max(...data.byDay.map((d) => d.spendUsd), 0.0001);
  const maxModel = Math.max(...data.byModel.map((m) => m.spendUsd), 0.0001);

  return (
    <div className="analytics-section">
      <div className="dash-section-head" style={{ marginBottom: 16 }}>
        <BarChart2 size={13} />
        <span>Spend Analytics</span>
        <span className="dash-count-small" style={{ marginLeft: "auto" }}>
          ${data.totalSpend.toFixed(4)} total · {data.completedCount}/{data.missionCount} missions · {data.taskCount} tasks
        </span>
      </div>

      <div className="analytics-grid">
        {/* By agent */}
        {data.byAgent.length > 0 && (
          <div className="analytics-panel">
            <div className="analytics-panel-title">Top Agents by Spend</div>
            <div className="analytics-bars">
              {data.byAgent.map((a) => (
                <div key={a.agentName} className="analytics-bar-row">
                  <span className="analytics-bar-label" title={a.agentName}>
                    <span>{a.emoji}</span> {a.agentName}
                  </span>
                  <div className="analytics-bar-track">
                    <div
                      className="analytics-bar-fill"
                      style={{ width: `${(a.spendUsd / maxAgent) * 100}%` }}
                    />
                  </div>
                  <span className="analytics-bar-val">${a.spendUsd.toFixed(4)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* By model */}
        {data.byModel.length > 0 && (
          <div className="analytics-panel">
            <div className="analytics-panel-title">Top Models by Spend</div>
            <div className="analytics-bars">
              {data.byModel.map((m) => (
                <div key={m.model} className="analytics-bar-row">
                  <span className="analytics-bar-label" title={m.model}>
                    {m.model.split("/").pop()?.slice(0, 22) ?? m.model}
                  </span>
                  <div className="analytics-bar-track">
                    <div
                      className="analytics-bar-fill analytics-bar-fill-violet"
                      style={{ width: `${(m.spendUsd / maxModel) * 100}%` }}
                    />
                  </div>
                  <span className="analytics-bar-val">${m.spendUsd.toFixed(4)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* By day — tiny spark bars */}
      {data.byDay.length > 1 && (
        <div className="analytics-panel" style={{ marginTop: 12 }}>
          <div className="analytics-panel-title">Daily Spend (last {data.byDay.length} days)</div>
          <div className="analytics-sparkline">
            {data.byDay.map((d) => (
              <div key={d.date} className="analytics-spark-col" title={`${d.date}: $${d.spendUsd.toFixed(4)}`}>
                <div
                  className="analytics-spark-bar"
                  style={{ height: `${Math.max(4, (d.spendUsd / maxDay) * 60)}px` }}
                />
                <span className="analytics-spark-label">{d.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function formatAgo(ts: number): string {
  const secs = Math.floor((Date.now() - ts) / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
