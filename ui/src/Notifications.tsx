import { useEffect, useRef, useState } from "react";
import { Bell, X, Check, CheckCheck, Zap, Info, AlertTriangle, AlertCircle, Bot } from "lucide-react";
import { type Notif, type NotifType, onNotif } from "./notif";

const LS_KEY = "founder.notifications";
const MAX_STORED = 200;

function loadStored(): Notif[] {
  try { return JSON.parse(localStorage.getItem(LS_KEY) ?? "[]"); } catch { return []; }
}
function saveStored(list: Notif[]) {
  localStorage.setItem(LS_KEY, JSON.stringify(list.slice(0, MAX_STORED)));
}

// ── Icon + colour per type ──────────────────────────────────────────────────
const TYPE_META: Record<NotifType, { icon: React.ReactNode; accent: string; bg: string }> = {
  success: { icon: <Check size={13} />,          accent: "#5fe3a1", bg: "rgba(95,227,161,.12)" },
  info:    { icon: <Info size={13} />,            accent: "#64c8ff", bg: "rgba(100,200,255,.12)" },
  warning: { icon: <AlertTriangle size={13} />,   accent: "#e8b04b", bg: "rgba(232,176,75,.12)" },
  error:   { icon: <AlertCircle size={13} />,     accent: "#ff7a6b", bg: "rgba(255,122,107,.12)" },
  agent:   { icon: <Bot size={13} />,             accent: "#b69cff", bg: "rgba(182,156,255,.12)" },
};

function timeAgo(ts: number) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 5)   return "just now";
  if (s < 60)  return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString("default", { month: "short", day: "numeric" });
}

// ── Toast (auto-dismiss in 2 s) ─────────────────────────────────────────────
function Toast({ n, onDone }: { n: Notif; onDone: () => void }) {
  const [visible, setVisible] = useState(false);
  const meta = TYPE_META[n.type];

  useEffect(() => {
    // mount → slide in
    const t1 = setTimeout(() => setVisible(true), 10);
    // after 2 s → slide out → remove
    const t2 = setTimeout(() => setVisible(false), 2100);
    const t3 = setTimeout(() => onDone(), 2500);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);

  return (
    <div className={`toast${visible ? " toast-in" : ""}`} style={{ "--toast-accent": meta.accent } as React.CSSProperties}>
      <div className="toast-icon" style={{ background: meta.bg, color: meta.accent }}>
        {meta.icon}
      </div>
      <div className="toast-body">
        <div className="toast-title">{n.title}</div>
        {n.body && <div className="toast-sub">{n.body}</div>}
      </div>
      <button className="toast-close" onClick={() => { setVisible(false); setTimeout(onDone, 300); }} title="Dismiss">
        <X size={11} />
      </button>
      <div className="toast-progress" />
    </div>
  );
}

// ── Toast stack (rendered at root level) ────────────────────────────────────
export function ToastStack() {
  const [toasts, setToasts] = useState<Notif[]>([]);

  useEffect(() => {
    return onNotif(n => {
      setToasts(prev => [...prev.slice(-4), n]); // keep max 5 visible
    });
  }, []);

  const dismiss = (id: string) => setToasts(prev => prev.filter(t => t.id !== id));

  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack">
      {toasts.map(t => <Toast key={t.id} n={t} onDone={() => dismiss(t.id)} />)}
    </div>
  );
}

// ── Notification panel (slide-in from right) ────────────────────────────────
export function NotifPanel({ onClose }: { onClose: () => void }) {
  const [notifs, setNotifs] = useState<Notif[]>(loadStored);
  const [filter, setFilter] = useState<NotifType | "all">("all");
  const panelRef = useRef<HTMLDivElement>(null);

  // subscribe to new notifications while panel is open
  useEffect(() => {
    return onNotif(n => {
      setNotifs(prev => {
        const next = [n, ...prev].slice(0, MAX_STORED);
        saveStored(next);
        return next;
      });
    });
  }, []);

  // mark all read when panel opens
  useEffect(() => {
    setNotifs(prev => {
      const next = prev.map(n => ({ ...n, read: true }));
      saveStored(next);
      return next;
    });
  }, []);

  // click-outside to close
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    setTimeout(() => document.addEventListener("mousedown", handler), 50);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  const clearAll  = () => { setNotifs([]); saveStored([]); };
  const dismissOne = (id: string) => {
    setNotifs(prev => { const next = prev.filter(n => n.id !== id); saveStored(next); return next; });
  };

  const shown = filter === "all" ? notifs : notifs.filter(n => n.type === filter);

  const FILTERS: { id: NotifType | "all"; label: string }[] = [
    { id: "all",     label: "All" },
    { id: "agent",   label: "Agent" },
    { id: "success", label: "Success" },
    { id: "warning", label: "Warning" },
    { id: "error",   label: "Error" },
    { id: "info",    label: "Info" },
  ];

  return (
    <div className="notif-overlay">
      <div className="notif-panel" ref={panelRef}>
        {/* Header */}
        <div className="notif-head">
          <div className="notif-head-left">
            <Bell size={15} style={{ color: "var(--gold)" }} />
            <span className="notif-head-title">Notifications</span>
            {notifs.length > 0 && <span className="notif-count-badge">{notifs.length}</span>}
          </div>
          <div className="notif-head-right">
            {notifs.length > 0 && (
              <button className="notif-clear-btn" onClick={clearAll}>
                <CheckCheck size={12} /> Clear all
              </button>
            )}
            <button className="notif-close-btn" onClick={onClose} title="Close notifications"><X size={14} /></button>
          </div>
        </div>

        {/* Filters */}
        <div className="notif-filters">
          {FILTERS.map(f => (
            <button
              key={f.id}
              className={`notif-filter-btn${filter === f.id ? " active" : ""}`}
              onClick={() => setFilter(f.id)}
            >
              {f.id !== "all" && (
                <span className="notif-filter-dot" style={{ background: TYPE_META[f.id as NotifType].accent }} />
              )}
              {f.label}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="notif-list">
          {shown.length === 0 && (
            <div className="notif-empty">
              <Bell size={28} style={{ opacity: 0.12 }} />
              <p>No notifications yet</p>
            </div>
          )}
          {shown.map(n => {
            const meta = TYPE_META[n.type];
            return (
              <div key={n.id} className={`notif-row${n.read ? "" : " unread"}`}>
                <div className="notif-row-icon" style={{ background: meta.bg, color: meta.accent }}>
                  {meta.icon}
                </div>
                <div className="notif-row-body">
                  <div className="notif-row-title">{n.title}</div>
                  {n.body && <div className="notif-row-sub">{n.body}</div>}
                  <div className="notif-row-time">{timeAgo(n.ts)}</div>
                </div>
                {!n.read && <div className="notif-unread-dot" />}
                <button
                  className="notif-row-dismiss"
                  onClick={() => dismissOne(n.id)}
                  title="Dismiss"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Bell button (used in navbar) ────────────────────────────────────────────
export function NotifBell({ onClick }: { onClick: () => void }) {
  const [unread, setUnread] = useState(() => loadStored().filter(n => !n.read).length);

  useEffect(() => {
    // recount on new notif
    return onNotif(() => {
      setUnread(loadStored().filter(n => !n.read).length + 1);
    });
  }, []);

  // when panel opens, reset count
  const handleClick = () => { setUnread(0); onClick(); };

  return (
    <button className="notif-bell-btn topnav-item" onClick={handleClick} title="Notifications">
      <Bell size={15} />
      Notifications
      {unread > 0 && (
        <span className="notif-bell-badge">{unread > 9 ? "9+" : unread}</span>
      )}
    </button>
  );
}

// ── Hook: persist new notifs to localStorage ────────────────────────────────
export function useNotifPersist() {
  useEffect(() => {
    return onNotif(n => {
      const prev = loadStored();
      saveStored([n, ...prev]);
    });
  }, []);
}
