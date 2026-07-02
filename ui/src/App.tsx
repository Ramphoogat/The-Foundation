import { useCallback, useEffect, useRef, useState } from "react";
import { applyTheme, getStoredTheme, getCustomTheme, applyCustomTheme } from "./theme";
import {
  LayoutDashboard,
  Rocket,
  Share2,
  KanbanSquare,
  Puzzle,
  Brain,
  Plug,
  Settings as SettingsIcon,
  Users,
  Layers,
  MessageSquare,
  Globe,
  Scale,
  BookOpen,
  FileText,
  Mail,
  CalendarDays,
  Lock,
  Loader2,
  Atom,
  X,
  Network,
} from "lucide-react";
import type { Agent, AppVersion, AuthUser, Division, FounderEvent, Mission, ServerInfo, Session } from "@founder/shared";
import { api, type MissionSnapshot, getAuthToken, setAuthToken } from "./api";
import { notifAgent, notifInfo, notifSuccess, notifError, notifWarn } from "./notif";
import { ToastStack, NotifBell, NotifPanel, useNotifPersist } from "./Notifications";
import { GlobalTooltip } from "./Tooltip";
import { useStream } from "./useStream";
import { Roster } from "./Roster";
import { MissionsView } from "./views/Missions";
import { SessionsView } from "./views/Sessions";
import { GraphView } from "./views/Graph";
import { KanbanView } from "./views/Kanban";
import { SkillsView } from "./views/Skills";
import { MemoryView } from "./views/Memory";
import { GatewaysView } from "./views/Gateways";
import { SettingsView } from "./views/Settings";
import { DashboardView } from "./views/Dashboard";
import { ChatView } from "./views/Chat";
import { ResearchView } from "./views/Research";
import { CompareView } from "./views/Compare";
import { CookbookView } from "./views/Cookbook";
import { DocumentsView } from "./views/Documents";
import { EmailView } from "./views/Email";
import { NotesView } from "./views/Notes";
import { CoreView } from "./views/Core";
import { GatekeeperView } from "./views/Gatekeeper";
import { DebateView } from "./views/Debate";
import { SwarmCanvasView } from "./views/SwarmCanvas";
import { Bootup } from "./Bootup";

export type Section =
  | "dashboard" | "missions" | "sessions" | "graph" | "kanban"
  | "skills" | "memory" | "gateways" | "core" | "settings"
  | "chat" | "research" | "compare" | "cookbook"
  | "documents" | "email" | "notes"
  | "gatekeeper" | "debate" | "swarm";

type SideItem =
  | { kind: "item"; id: Section; label: string; icon: typeof Rocket }
  | { kind: "group"; label: string };

// Sidebar: workflow-focused navigation
const SIDE_NAV: SideItem[] = [
  { kind: "group", label: "Agency" },
  { kind: "item", id: "missions",   label: "Missions",   icon: Rocket },
  { kind: "item", id: "graph",      label: "Graph",      icon: Share2 },
  { kind: "item", id: "kanban",     label: "Kanban",     icon: KanbanSquare },
  { kind: "item", id: "sessions",   label: "Sessions",   icon: Layers },
  { kind: "item", id: "gatekeeper", label: "Gatekeeper", icon: Lock },

  { kind: "group", label: "Content" },
  { kind: "item", id: "documents", label: "Docs",     icon: FileText },
  { kind: "item", id: "email",     label: "Email",    icon: Mail },
  { kind: "item", id: "notes",     label: "Notes",    icon: CalendarDays },

  { kind: "group", label: "AI" },
  { kind: "item", id: "chat",      label: "Chat",     icon: MessageSquare },
  { kind: "item", id: "research",  label: "Research", icon: Globe },
  { kind: "item", id: "compare",   label: "Compare",  icon: Scale },
  { kind: "item", id: "cookbook",  label: "Cookbook", icon: BookOpen },
  { kind: "item", id: "debate",    label: "Debate",   icon: Users },
  { kind: "item", id: "swarm",     label: "Swarm",    icon: Network },
];

// Top navbar: utility / config items
const TOP_NAV: { id: Section; label: string; icon: typeof Rocket }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "memory",    label: "Memory",    icon: Brain },
  { id: "skills",    label: "Skills",    icon: Puzzle },
  { id: "gateways",  label: "Gateways",  icon: Plug },
];

const TOP_NAV_RIGHT: { id: Section; label: string; icon: typeof Rocket }[] = [
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

export interface Runtime {
  info: ServerInfo | null;
  agents: Agent[];
  divisions: Division[];
  missions: Mission[];
  sessions: Session[];
  activeSessionId: string;
  setActiveSessionId: (id: string) => void;
  refreshSessions: () => Promise<void>;
  activeId: string | null;
  snap: MissionSnapshot | null;
  feed: FounderEvent[];
  deltas: Record<string, string>;
  liveTask: string | null;
  launching: boolean;
  openMission: (id: string) => Promise<void>;
  launch: (desire: string, model?: string) => Promise<void>;
  deleteMission: (id: string) => Promise<void>;
  goSection: (s: Section) => void;
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [selected, setSelected] = useState<AuthUser | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.authUsers().then(u => {
      setUsers(u);
      if (u.length === 1) setSelected(u[0]);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (selected) setTimeout(() => pinRef.current?.focus(), 80);
  }, [selected]);

  const tryLogin = async () => {
    if (!pin.trim() || !selected) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.authLogin(selected.id, pin);
      if (res.ok && res.token) {
        setAuthToken(res.token);
        onUnlock();
      } else {
        setError("Incorrect PIN.");
      }
    } catch {
      setError("Incorrect PIN.");
    } finally {
      setBusy(false);
      setPin("");
    }
  };

  return (
    <div style={{
      position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
      background: "var(--bg)", zIndex: 9999,
    }}>
      <div style={{ width: 360, display: "flex", flexDirection: "column", gap: 20, alignItems: "center", padding: 40 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: 700, fontSize: 20, marginBottom: 4, letterSpacing: 2 }}>THE FOUNDATION</div>
          <div style={{ color: "var(--paper-faint)", fontSize: 13 }}>
            {selected ? `Welcome, ${selected.name}` : "Select your account to continue"}
          </div>
        </div>

        {/* User picker */}
        {!selected && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center", width: "100%" }}>
            {users.map(u => (
              <button
                key={u.id}
                onClick={() => setSelected(u)}
                style={{
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
                  background: "var(--ink-800)", border: "1px solid var(--line-soft)",
                  borderRadius: 14, padding: "18px 24px", cursor: "pointer",
                  transition: "border-color 0.15s, background 0.15s", minWidth: 100,
                }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = u.color)}
                onMouseLeave={e => (e.currentTarget.style.borderColor = "var(--line-soft)")}
              >
                <div style={{
                  width: 52, height: 52, borderRadius: "50%", fontSize: 26,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  background: `${u.color}22`, border: `2px solid ${u.color}55`,
                }}>{u.emoji}</div>
                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--paper)" }}>{u.name}</span>
                {u.role === "admin" && (
                  <span style={{ fontSize: 10, color: u.color, background: `${u.color}22`, padding: "2px 8px", borderRadius: 6 }}>admin</span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* PIN entry for selected user */}
        {selected && (
          <>
            <div style={{
              width: 64, height: 64, borderRadius: "50%", fontSize: 32,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: `${selected.color}22`, border: `2px solid ${selected.color}55`,
            }}>{selected.emoji}</div>

            {error && <div className="alert alert-error" style={{ width: "100%", textAlign: "center" }}>{error}</div>}

            <input
              ref={pinRef}
              className="text-in"
              type="password"
              placeholder="Enter PIN"
              value={pin}
              onChange={e => setPin(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") tryLogin(); }}
              style={{ width: "100%", textAlign: "center", fontSize: 22, letterSpacing: 8 }}
            />
            <button className="btn btn-primary" style={{ width: "100%" }} onClick={tryLogin} disabled={busy || !pin}>
              {busy ? <Loader2 size={16} className="spin" /> : "Unlock"}
            </button>
            {users.length > 1 && (
              <button
                style={{ background: "none", border: "none", color: "var(--paper-faint)", fontSize: 12, cursor: "pointer" }}
                onClick={() => { setSelected(null); setPin(""); setError(null); }}
              >
                ← Switch account
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── Keyboard shortcuts reference panel ──────────────────────────────────────
type ShortcutDefinition = {
  id: string;
  desc: string;
  defaultChord: string;
  editable?: boolean;
  section?: Section;
};

const SHORTCUT_STORAGE_KEY = "founder.keyboard-shortcuts.v1";
const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  { id: "toggle-shortcuts", desc: "Show this panel", defaultChord: "Shift+Slash" },
  { id: "close-overlays", desc: "Close active overlay", defaultChord: "Escape" },
  { id: "mission-dispatch", desc: "Open mission dispatch", defaultChord: "Ctrl+KeyK", editable: true },
  { id: "settings", desc: "Go to Settings", defaultChord: "Ctrl+Comma", editable: true, section: "settings" },
  { id: "core", desc: "Go to Core", defaultChord: "Ctrl+Digit0", editable: true, section: "core" },
  { id: "missions", desc: "Go to Missions", defaultChord: "Ctrl+Digit1", editable: true, section: "missions" },
  { id: "graph", desc: "Go to Graph", defaultChord: "Ctrl+Digit2", editable: true, section: "graph" },
  { id: "kanban", desc: "Go to Kanban", defaultChord: "Ctrl+Digit3", editable: true, section: "kanban" },
  { id: "sessions", desc: "Go to Sessions", defaultChord: "Ctrl+Digit4", editable: true, section: "sessions" },
  { id: "documents", desc: "Go to Documents", defaultChord: "Ctrl+Digit5", editable: true, section: "documents" },
  { id: "email", desc: "Go to Email", defaultChord: "Ctrl+Digit6", editable: true, section: "email" },
  { id: "notes", desc: "Go to Notes", defaultChord: "Ctrl+Digit7", editable: true, section: "notes" },
  { id: "chat", desc: "Go to Chat", defaultChord: "Ctrl+Digit8", editable: true, section: "chat" },
  { id: "research", desc: "Go to Research", defaultChord: "Ctrl+Digit9", editable: true, section: "research" },
  { id: "gatekeeper", desc: "Go to Gatekeeper", defaultChord: "Ctrl+Shift+Digit1", editable: true, section: "gatekeeper" },
  { id: "compare", desc: "Go to Compare", defaultChord: "Ctrl+Shift+Digit2", editable: true, section: "compare" },
  { id: "cookbook", desc: "Go to Cookbook", defaultChord: "Ctrl+Shift+Digit3", editable: true, section: "cookbook" },
  { id: "debate", desc: "Go to Debate", defaultChord: "Ctrl+Shift+Digit4", editable: true, section: "debate" },
  { id: "swarm", desc: "Go to Swarm", defaultChord: "Ctrl+Shift+Digit5", editable: true, section: "swarm" },
  { id: "dashboard", desc: "Go to Dashboard", defaultChord: "Ctrl+Shift+Digit6", editable: true, section: "dashboard" },
  { id: "memory", desc: "Go to Memory", defaultChord: "Ctrl+Shift+Digit7", editable: true, section: "memory" },
  { id: "skills", desc: "Go to Skills", defaultChord: "Ctrl+Shift+Digit8", editable: true, section: "skills" },
  { id: "gateways", desc: "Go to Gateways", defaultChord: "Ctrl+Shift+Digit9", editable: true, section: "gateways" },
  { id: "sleep-wake", desc: "Sleep / wake system", defaultChord: "Ctrl+Shift+KeyL", editable: true },
];

const DEFAULT_SHORTCUT_BINDINGS = Object.fromEntries(
  SHORTCUT_DEFINITIONS.map(def => [def.id, def.defaultChord]),
) as Record<string, string>;

function loadShortcutBindings(): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(SHORTCUT_STORAGE_KEY) || "{}") as Record<string, unknown>;
    return Object.fromEntries(SHORTCUT_DEFINITIONS.map(def => [
      def.id,
      typeof saved[def.id] === "string" ? saved[def.id] : def.defaultChord,
    ])) as Record<string, string>;
  } catch {
    return { ...DEFAULT_SHORTCUT_BINDINGS };
  }
}

function keyboardEventChord(e: KeyboardEvent | React.KeyboardEvent): string | null {
  if (["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"].includes(e.code)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  parts.push(e.code || e.key);
  return parts.join("+");
}

function shortcutKeys(chord: string): string[] {
  if (chord === "Shift+Slash") return ["?"];
  return chord.split("+").map(part => {
    if (part === "Escape") return "Esc";
    if (part === "Comma") return ",";
    if (part.startsWith("Digit")) return part.slice(5);
    if (part.startsWith("Key")) return part.slice(3);
    return part;
  });
}

function ShortcutsPanel({
  bindings,
  onSave,
  onClose,
}: {
  bindings: Record<string, string>;
  onSave: (next: Record<string, string>) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({ ...bindings });
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const beginEdit = () => {
    setDraft({ ...bindings });
    setError(null);
    setEditing(true);
  };

  const recordShortcut = (def: ShortcutDefinition, e: React.KeyboardEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") { setRecordingId(null); setError(null); return; }
    const chord = keyboardEventChord(e);
    if (!chord) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      setError("Custom shortcuts must include Ctrl or Alt.");
      return;
    }
    const conflict = SHORTCUT_DEFINITIONS.find(other => other.id !== def.id && draft[other.id] === chord);
    if (conflict) {
      setError(`Already assigned to “${conflict.desc}”.`);
      return;
    }
    setDraft(current => ({ ...current, [def.id]: chord }));
    setRecordingId(null);
    setError(null);
  };

  const save = () => {
    const chords = Object.values(draft);
    if (new Set(chords).size !== chords.length) {
      setError("Every shortcut must use a unique key combination.");
      return;
    }
    onSave(draft);
    setEditing(false);
    setRecordingId(null);
    setError(null);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div style={{ background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 14, padding: "28px 32px", width: "min(560px,90vw)", maxHeight: "80vh", overflowY: "auto" }} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Keyboard Shortcuts</div>
            {editing && <div style={{ marginTop: 3, color: "var(--paper-faint)", fontSize: 11 }}>Select a shortcut, then press its new key combination.</div>}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {!editing && <button className="btn btn-ghost sm" onClick={beginEdit}>Edit</button>}
            <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {SHORTCUT_DEFINITIONS.map(def => (
            <div key={def.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, fontSize: 13 }}>
              <span style={{ color: "var(--paper-dim)" }}>{def.desc}</span>
              {editing && def.editable ? (
                <button
                  type="button"
                  className="btn btn-ghost sm"
                  style={{ minWidth: 130, justifyContent: "center", fontFamily: "var(--font-mono)", color: recordingId === def.id ? "var(--gold)" : undefined }}
                  onClick={() => { setRecordingId(def.id); setError(null); }}
                  onKeyDown={e => recordingId === def.id && recordShortcut(def, e)}
                >
                  {recordingId === def.id ? "Press keys…" : shortcutKeys(draft[def.id]).join(" + ")}
                </button>
              ) : (
                <div style={{ display: "flex", gap: 4 }}>
                  {shortcutKeys(editing ? draft[def.id] : bindings[def.id]).map(k => (
                    <kbd key={k} style={{ background: "var(--ink-700)", border: "1px solid var(--line)", borderRadius: 5, padding: "2px 8px", fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--paper)" }}>{k}</kbd>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        {error && <div style={{ marginTop: 14, color: "var(--rose)", fontSize: 12 }}>{error}</div>}
        {editing && (
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--line-soft)" }}>
            <button className="btn btn-ghost sm" onClick={() => { setDraft({ ...DEFAULT_SHORTCUT_BINDINGS }); setRecordingId(null); setError(null); }}>Restore defaults</button>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-ghost sm" onClick={() => { setEditing(false); setRecordingId(null); setError(null); }}>Cancel</button>
              <button className="btn btn-primary sm" onClick={save}>Save shortcuts</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function NavVersionChip({ version }: { version: AppVersion }) {
  const [hover, setHover] = useState(false);
  return (
    <div
      style={{ position: "relative" }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div style={{
        fontSize: 10, fontWeight: 700, letterSpacing: "0.05em",
        padding: "3px 9px", borderRadius: 20, cursor: "default",
        background: "color-mix(in srgb, var(--gold) 14%, transparent)",
        border: "1px solid color-mix(in srgb, var(--gold) 28%, transparent)",
        color: "var(--gold)", whiteSpace: "nowrap", lineHeight: 1.4,
        userSelect: "none",
      }}>
        {version.tag ?? "v.?"}
      </div>
      {hover && (
        <div style={{
          position: "absolute", top: "calc(100% + 8px)", left: "50%",
          transform: "translateX(-50%)",
          background: "var(--ink-850, var(--ink-800))",
          border: "1px solid var(--line-soft)",
          borderRadius: 10, padding: "10px 14px",
          boxShadow: "0 6px 24px rgba(0,0,0,0.5)",
          zIndex: 9999, pointerEvents: "none", minWidth: 170,
          whiteSpace: "nowrap",
        }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.05em", color: "var(--gold)", marginBottom: 4 }}>
            {version.tag}
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--paper)" }}>
            {version.label}
          </div>
          {version.description && (
            <div style={{ fontSize: 11, color: "var(--paper-faint)", marginTop: 4, lineHeight: 1.5, whiteSpace: "normal", maxWidth: 220 }}>
              {version.description}
            </div>
          )}
          <div style={{
            fontSize: 10, color: "var(--paper-faint)", marginTop: 7,
            paddingTop: 6, borderTop: "1px solid var(--line-soft)",
          }}>
            {new Date(version.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
          </div>
        </div>
      )}
    </div>
  );
}

export function App() {
  useEffect(() => {
    applyTheme(getStoredTheme());
    const ct = getCustomTheme();
    if (ct) applyCustomTheme(ct.vars);
  }, []);

  const [authChecked, setAuthChecked] = useState(false);
  const [locked, setLocked] = useState(false);
  const [bootPhase, setBootPhase] = useState<"waiting" | "revealed" | "sleeping">(
    () => document.documentElement.dataset.foundationBoot === "revealed" ? "revealed" : "waiting",
  );
  const [bootCycle, setBootCycle] = useState(0);
  const [bootMode, setBootMode] = useState<"startup" | "wake">("startup");

  // Track whether the system went to sleep so the reveal handler knows it's a wake.
  const wasSleepingRef = useRef(false);

  useEffect(() => {
    const reveal = () => {
      setBootPhase("revealed");
      if (wasSleepingRef.current) {
        wasSleepingRef.current = false;
        notifSuccess("Good morning", "The Foundation is awake and ready.");
      }
    };
    const sleep = () => {
      setBootPhase("sleeping");
      wasSleepingRef.current = true;
      notifInfo("Going to sleep", "The Foundation is locked. Press Ctrl+Shift+L to wake.");
    };
    window.addEventListener("foundation-preloader-reveal", reveal);
    window.addEventListener("foundation-preloader-sleep", sleep);
    return () => {
      window.removeEventListener("foundation-preloader-reveal", reveal);
      window.removeEventListener("foundation-preloader-sleep", sleep);
    };
  }, []);

  useEffect(() => {
    api.authStatus().then(s => {
      if (s.enabled && !getAuthToken()) setLocked(true);
      setAuthChecked(true);
    }).catch(() => setAuthChecked(true));
  }, []);

  const [section, setSection] = useState<Section>("core");
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSessionId, setActiveSessionIdState] = useState<string>(
    () => localStorage.getItem("founder.session") || "default",
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [snap, setSnap] = useState<MissionSnapshot | null>(null);
  const [feed, setFeed] = useState<FounderEvent[]>([]);
  const [deltas, setDeltas] = useState<Record<string, string>>({});
  const [liveTask, setLiveTask] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [latestVersion, setLatestVersion] = useState<AppVersion | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutBindings, setShortcutBindings] = useState<Record<string, string>>(loadShortcutBindings);

  const saveShortcutBindings = useCallback((next: Record<string, string>) => {
    setShortcutBindings(next);
    localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(next));
  }, []);

  // persist all notifications to localStorage
  useNotifPersist();

  // Global keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement).isContentEditable;
      const chord = keyboardEventChord(e);
      if (!chord) return;
      const shortcut = SHORTCUT_DEFINITIONS.find(def => shortcutBindings[def.id] === chord);
      if (!shortcut || (typing && shortcut.id !== "close-overlays")) return;
      e.preventDefault();

      if (shortcut.id === "toggle-shortcuts") {
        setShortcutsOpen(open => !open);
        return;
      }
      if (shortcut.id === "close-overlays") {
        setShortcutsOpen(false);
        setNotifOpen(false);
        setRosterOpen(false);
        return;
      }
      if (shortcut.id === "sleep-wake") {
        setShortcutsOpen(false);
        setBootPhase("sleeping");
        setBootMode("wake");
        setBootCycle(cycle => cycle + 1);
        return;
      }
      if (shortcut.id === "mission-dispatch") {
        setShortcutsOpen(false);
        setSection("missions");
        window.setTimeout(() => {
          document.querySelector<HTMLElement>(".dispatch-input, .mission-console textarea, .console-input")?.focus();
        }, 60);
        return;
      }
      if (shortcut.section) {
        setShortcutsOpen(false);
        setSection(shortcut.section);
      }
      return;
      // ? — shortcuts panel (not while typing)
      // Escape — close any open overlay
      // Ctrl/Cmd + K — focus dispatch
      // Ctrl/Cmd + number — jump to section
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [shortcutBindings]);

  // welcome toast — once per browser session to prevent log accumulation
  useEffect(() => {
    // Purge any previously stored welcome duplicates from localStorage
    const LS_KEY = "founder.notifications";
    const WELCOME_TITLE = "Welcome to The Foundation";
    try {
      const stored: { title?: string }[] = JSON.parse(localStorage.getItem(LS_KEY) ?? "[]");
      const pruned = stored.filter((n) => n.title !== WELCOME_TITLE);
      if (pruned.length !== stored.length) {
        localStorage.setItem(LS_KEY, JSON.stringify(pruned));
      }
    } catch { /* ignore */ }

    if (sessionStorage.getItem("founder.welcomed")) return;
    sessionStorage.setItem("founder.welcomed", "1");
    setTimeout(() => notifInfo(WELCOME_TITLE, "Your AI agency is ready. Launch a mission to get started."), 900);
  }, []);

  const refreshMissions = useCallback(
    (sid?: string) => api.missions(sid ?? activeSessionId).then(setMissions).catch(() => {}),
    [activeSessionId],
  );
  const refreshInfo = useCallback(() => api.info().then(setInfo).catch(() => {}), []);
  const refreshSessions = useCallback(() => api.sessions().then(setSessions).catch(() => {}), []);
  const refreshLatestVersion = useCallback(() => {
    api.listVersions().then((vs) => {
      if (!vs.length) { setLatestVersion(null); return; }
      const activeId = localStorage.getItem("founder.active-version-id");
      const pinned = activeId ? vs.find((v) => v.id === activeId) : null;
      setLatestVersion(pinned ?? vs[0]);
    }).catch(() => {});
  }, []);

  const setActiveSessionId = useCallback((id: string) => {
    localStorage.setItem("founder.session", id);
    setActiveSessionIdState(id);
    setActiveId(null);
    setSnap(null);
    setFeed([]);
    setDeltas({});
    setLiveTask(null);
    api.missions(id).then(setMissions).catch(() => {});
  }, []);

  useEffect(() => {
    refreshInfo();
    refreshSessions();
    api.agents().then(setAgents).catch(() => {});
    api.divisions().then(setDivisions).catch(() => {});
    refreshMissions();
    refreshLatestVersion();
  }, []);

  const openMission = useCallback(async (id: string) => {
    setActiveId(id);
    setDeltas({});
    setLiveTask(null);
    const s = await api.mission(id);
    setSnap(s);
    setFeed(s.events.filter((e) => e.message).slice(-120));
  }, []);

  const refetchTimer = useRef<number | null>(null);
  const scheduleRefetch = useCallback((id: string) => {
    if (refetchTimer.current) window.clearTimeout(refetchTimer.current);
    refetchTimer.current = window.setTimeout(() => {
      api.mission(id).then(setSnap).catch(() => {});
      refreshMissions();
    }, 160);
  }, []);

  useStream(activeId, (e) => {
    if (e.type === "task.delta") {
      const taskId = (e.data as any)?.taskId as string;
      const chunk = (e.data as any)?.chunk as string;
      if (taskId) {
        setLiveTask(taskId);
        setDeltas((d) => ({ ...d, [taskId]: (d[taskId] ?? "") + chunk }));
      }
      return;
    }
    if (e.type === "task.thinking") setLiveTask((e.data as any)?.taskId ?? null);

    // ── Agent event notifications ──────────────────────────────────────────
    if (e.type === "mission.status") {
      const status = (e.data as any)?.status;
      const title  = snap?.mission?.title ?? "Mission";
      if (status === "completed") {
        notifSuccess("Mission complete", `"${title}" finished successfully.`);
      } else if (status === "failed" || status === "aborted") {
        notifError("Mission failed", `"${title}" encountered an error.`);
      } else if (status === "awaiting_approval") {
        notifInfo("Plan ready", "Review and approve the mission plan.");
      } else if (status === "waiting_for_approval") {
        notifWarn("Approval required", "A high-impact tool call is paused for your review.");
      }
    } else if (e.type === "approval.requested") {
      notifWarn("Tool approval required", e.message ?? "Review the pending tool payload.");
    } else if (e.type === "task.review") {
      const status = (e.data as any)?.status;
      if (status === "revised" || status === "passed") notifAgent("Peer review complete", e.message);
    } else if (e.type === "task.status") {
      const status = (e.data as any)?.status;
      const label  = (e.data as any)?.agentName ?? "Agent";
      if (status === "done") {
        notifAgent("Task complete", `${label} finished a task.`);
      } else if (status === "blocked") {
        notifError("Task blocked", `${label} is waiting on a dependency.`);
      }
    } else if (e.type === "artifact.created") {
      const name = (e.data as any)?.name ?? "Artifact";
      notifSuccess("Artifact created", name);
    }

    if (e.message) setFeed((f) => [...f.slice(-140), e]);
    if (activeId) scheduleRefetch(activeId);
  });

  async function launch(desire: string, model?: string) {
    if (!desire.trim() || launching) return;
    if (!info?.configured) {
      setSection("settings");
      notifError("No model configured", "Add an API key in Settings → Providers first.");
      return;
    }
    setLaunching(true);
    try {
      const m = await api.createMission(desire, activeSessionId, model);
      await refreshMissions();
      await openMission(m.id);
      setSection("missions");
      notifAgent("Mission launched", desire.length > 60 ? desire.slice(0, 60) + "…" : desire);
    } catch (err) {
      notifError("Launch failed", (err as Error).message);
    } finally {
      setLaunching(false);
    }
  }

  async function deleteMission(id: string) {
    await api.deleteMission(id);
    if (activeId === id) {
      setActiveId(null);
      setSnap(null);
      setFeed([]);
      setDeltas({});
      setLiveTask(null);
    }
    await refreshMissions();
  }

  const rt: Runtime = {
    info, agents, divisions, missions, sessions,
    activeSessionId, setActiveSessionId, refreshSessions,
    activeId, snap, feed, deltas, liveTask, launching,
    openMission, launch, deleteMission,
    goSection: setSection,
  };

  if (!authChecked) return (
    <>
      <Bootup key={bootCycle} mode={bootMode} />
      <div className={`shell boot-${bootPhase}`} style={{ display: "flex", alignItems: "center", justifyContent: "center" }}><Loader2 className="spin" /></div>
    </>
  );
  if (locked) return (
    <>
      <Bootup key={bootCycle} mode={bootMode} />
      <LockScreen onUnlock={() => setLocked(false)} />
    </>
  );

  return (
    <>
    <Bootup key={bootCycle} mode={bootMode} />
    <div className={`shell boot-${bootPhase}`}>
      {/* ── Top navbar ── */}
      <header className="topbar">
        <span className="topbar-mark">THE FOUNDATION</span>
        <span className="topbar-sep" />

        {TOP_NAV.map((n) => (
          <button
            key={n.id}
            className={`topnav-item ${section === n.id ? "active" : ""}`}
            onClick={() => setSection(n.id)}
          >
            <n.icon size={15} />
            {n.label}
          </button>
        ))}

        {/* ── Core button + active version chip — pinned to centre ── */}
        <div style={{ position: "absolute", left: "55%", transform: "translateX(-50%)", display: "flex", alignItems: "center", gap: 8 }}>
          <button
            className={`topnav-item core-nav ${section === "core" ? "active" : ""}`}
            onClick={() => setSection("core")}
            title="FoundationCore"
          >
            <Atom size={15} />
            Core
          </button>
          {latestVersion && <NavVersionChip version={latestVersion} />}
        </div>

        <div className="topbar-right">
          <NotifBell onClick={() => setNotifOpen(o => !o)} />
          {TOP_NAV_RIGHT.map((n) => (
            <button
              key={n.id}
              className={`topnav-item ${section === n.id ? "active" : ""}`}
              onClick={() => setSection(n.id)}
              title={n.label}
            >
              <n.icon size={15} />
              {n.label}
            </button>
          ))}
          <span className="topbar-sep" />
          <button
            className="topnav-item"
            onClick={() => setRosterOpen(true)}
            title="Roster"
          >
            <Users size={15} />
            Roster
          </button>
          <button
            className="topnav-item"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            style={{ fontFamily: "var(--font-mono)", fontSize: 13, fontWeight: 700 }}
          >
            ?
          </button>
        </div>
      </header>

      {/* ── Sidebar + workspace ── */}
      <div className="shell-body">
        <nav className="navrail">
          {SIDE_NAV.map((n, i) =>
            n.kind === "group" ? (
              <div className="navgroup" key={`g-${i}`}>{n.label}</div>
            ) : (
              <button
                key={n.id}
                className={`navitem ${section === n.id ? "active" : ""}`}
                onClick={() => setSection(n.id)}
                title={n.label}
              >
                <n.icon size={19} />
                <span>{n.label}</span>
              </button>
            )
          )}
        </nav>

        <div className="workspace">
          {section === "chat"      && <ChatView />}
          {section === "research"  && <ResearchView onOpenRoster={() => setRosterOpen(true)} />}
          {section === "compare"   && <CompareView />}
          {section === "cookbook"  && <CookbookView />}
          {section === "documents" && <DocumentsView />}
          {section === "email"     && <EmailView />}
          {section === "notes"     && <NotesView />}
          {section === "dashboard" && <DashboardView rt={rt} />}
          {section === "sessions"  && <SessionsView rt={rt} />}
          {section === "missions"  && <MissionsView rt={rt} />}
          {section === "graph"     && <GraphView rt={rt} />}
          {section === "kanban"    && <KanbanView rt={rt} />}
          {section === "skills"    && <SkillsView />}
          {section === "memory"    && <MemoryView agents={agents} />}
          {section === "gateways"   && <GatewaysView />}
          {section === "gatekeeper" && <GatekeeperView />}
          {section === "debate"     && <DebateView />}
          {section === "swarm"      && <SwarmCanvasView agents={agents} divisions={divisions} />}
          {section === "core"       && <CoreView rt={rt} />}
          {section === "settings"  && <SettingsView agents={agents} divisions={divisions} onChanged={() => { refreshInfo(); refreshLatestVersion(); }} />}
        </div>
      </div>

      {rosterOpen && (
        <Roster
          agents={agents}
          divisions={divisions}
          onClose={() => setRosterOpen(false)}
          onAgentsChanged={() => {
            api.agents().then(setAgents).catch(() => {});
            api.divisions().then(setDivisions).catch(() => {});
          }}
        />
      )}
      {notifOpen && <NotifPanel onClose={() => setNotifOpen(false)} />}
      {shortcutsOpen && (
        <ShortcutsPanel
          bindings={shortcutBindings}
          onSave={saveShortcutBindings}
          onClose={() => setShortcutsOpen(false)}
        />
      )}
    </div>
    <ToastStack />
    <GlobalTooltip />
    </>
  );
}
