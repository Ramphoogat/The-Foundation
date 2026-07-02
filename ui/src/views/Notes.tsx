import { useEffect, useRef, useState } from "react";
import {
  Plus, Trash2, Check, ChevronLeft, ChevronRight,
  StickyNote, ListTodo, CalendarDays, Flag, Circle,
} from "lucide-react";
import type { Mission } from "@founder/shared";
import { api } from "../api";
import { notifSuccess } from "../notif";

type Tab = "notes" | "todos" | "calendar";
type CalView = "month" | "week" | "day" | "year";
type Priority = "high" | "medium" | "low";

interface Note { id: string; title: string; content: string; createdAt: number; }
interface Todo { id: string; text: string; done: boolean; priority: Priority; createdAt: number; }

const LS_NOTES = "founder.notes.notes";
const LS_TODOS = "founder.notes.todos";
const load = <T,>(key: string, fb: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") ?? fb; } catch { return fb; } };
const save = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v));

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS_SHORT  = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const DAYS_LETTER = ["S","M","T","W","T","F","S"];

const PRIORITY_META: Record<Priority, { color: string; label: string }> = {
  high:   { color: "#ff7a6b", label: "High" },
  medium: { color: "#e8b04b", label: "Med"  },
  low:    { color: "#5fe3a1", label: "Low"  },
};

export function NotesView() {
  const [tab, setTab]         = useState<Tab>("notes");
  const [notes, setNotes]     = useState<Note[]>(() => load(LS_NOTES, []));
  const [todos, setTodos]     = useState<Todo[]>(() => load(LS_TODOS, []));
  const [activeNote, setActive] = useState<string | null>(() => load<Note[]>(LS_NOTES, [])[0]?.id ?? null);
  const [todoInput, setTodoInput] = useState("");
  const [todoPriority, setPriority] = useState<Priority>("medium");
  const [missions, setMissions]   = useState<Mission[]>([]);
  const [calDate, setCalDate]     = useState(() => new Date());
  const [calView, setCalView]     = useState<CalView>("month");
  const todoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { api.missions().then(setMissions).catch(() => {}); }, []);

  // ── Notes ──────────────────────────────────────────────────────────────────
  const newNote = () => {
    const n: Note = { id: `${Date.now()}`, title: "Untitled note", content: "", createdAt: Date.now() };
    const next = [n, ...notes]; setNotes(next); save(LS_NOTES, next); setActive(n.id);
    notifSuccess("Note created", "Untitled note");
  };
  const delNote = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = notes.filter(n => n.id !== id); setNotes(next); save(LS_NOTES, next);
    if (activeNote === id) setActive(next[0]?.id ?? null);
  };
  const patchNote = (id: string, f: Partial<Note>) => {
    const next = notes.map(n => n.id === id ? { ...n, ...f } : n);
    setNotes(next); save(LS_NOTES, next);
  };
  const note = notes.find(n => n.id === activeNote) ?? null;

  // ── Todos ──────────────────────────────────────────────────────────────────
  const addTodo = () => {
    if (!todoInput.trim()) return;
    const t: Todo = { id: `${Date.now()}`, text: todoInput.trim(), done: false, priority: todoPriority, createdAt: Date.now() };
    const next = [t, ...todos]; setTodos(next); save(LS_TODOS, next);
    notifSuccess("Task added", t.text.length > 50 ? t.text.slice(0, 50) + "…" : t.text);
    setTodoInput(""); todoInputRef.current?.focus();
  };
  const toggleTodo = (id: string) => {
    const next = todos.map(t => t.id === id ? { ...t, done: !t.done } : t);
    setTodos(next); save(LS_TODOS, next);
  };
  const delTodo = (id: string) => {
    const next = todos.filter(t => t.id !== id); setTodos(next); save(LS_TODOS, next);
  };
  const clearDone = () => {
    const next = todos.filter(t => !t.done); setTodos(next); save(LS_TODOS, next);
  };
  const pending   = todos.filter(t => !t.done);
  const completed = todos.filter(t => t.done);

  // ── Calendar helpers ───────────────────────────────────────────────────────
  const today = new Date();

  const missionsByDay = (year: number, month: number) => {
    const map: Record<string, Mission[]> = {};
    missions.forEach(m => {
      const d = new Date(m.createdAt);
      if (d.getFullYear() === year && d.getMonth() === month) {
        const key = d.getDate().toString();
        (map[key] ??= []).push(m);
      }
    });
    return map;
  };

  const navCal = (dir: 1 | -1) => {
    setCalDate(prev => {
      const d = new Date(prev);
      if (calView === "month") d.setMonth(d.getMonth() + dir);
      else if (calView === "year") d.setFullYear(d.getFullYear() + dir);
      else if (calView === "week") d.setDate(d.getDate() + dir * 7);
      else d.setDate(d.getDate() + dir);
      return d;
    });
  };

  const headerLabel = () => {
    if (calView === "year") return calDate.getFullYear().toString();
    if (calView === "month") return `${MONTHS[calDate.getMonth()]} ${calDate.getFullYear()}`;
    if (calView === "day") return calDate.toLocaleDateString("default", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    // week
    const start = new Date(calDate);
    start.setDate(start.getDate() - start.getDay());
    const end = new Date(start); end.setDate(start.getDate() + 6);
    return `${start.toLocaleDateString("default",{month:"short",day:"numeric"})} – ${end.toLocaleDateString("default",{month:"short",day:"numeric",year:"numeric"})}`;
  };

  const sameDay = (a: Date, b: Date) =>
    a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();

  // ── Calendar: Month View ───────────────────────────────────────────────────
  const MonthView = () => {
    const y = calDate.getFullYear(), m = calDate.getMonth();
    const firstDay   = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const byDay = missionsByDay(y, m);

    return (
      <div className="cal-month-grid">
        {DAYS_SHORT.map(d => (
          <div key={d} className="cal-dow">{d}</div>
        ))}
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`gap-${i}`} className="cal-cell cal-cell-empty" />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const ms  = byDay[day.toString()] ?? [];
          const isT = today.getDate() === day && today.getMonth() === m && today.getFullYear() === y;
          return (
            <div key={day} className={`cal-cell${isT ? " cal-today" : ""}`}>
              <span className="cal-day-num">{day}</span>
              {ms.slice(0, 2).map(mi => (
                <div key={mi.id} className="cal-event" title={mi.title}>{mi.title}</div>
              ))}
              {ms.length > 2 && <div className="cal-event-more">+{ms.length - 2}</div>}
            </div>
          );
        })}
      </div>
    );
  };

  // ── Calendar: Week View ────────────────────────────────────────────────────
  const WeekView = () => {
    const start = new Date(calDate);
    start.setDate(start.getDate() - start.getDay());
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });

    return (
      <div className="cal-week-grid">
        {days.map((d, i) => {
          const isT = sameDay(d, today);
          const ms  = missions.filter(m => sameDay(new Date(m.createdAt), d));
          return (
            <div key={i} className={`cal-week-col${isT ? " cal-today-col" : ""}`}>
              <div className="cal-week-head">
                <span className="cal-week-dow">{DAYS_SHORT[d.getDay()]}</span>
                <span className={`cal-week-num${isT ? " cal-today-badge" : ""}`}>{d.getDate()}</span>
              </div>
              <div className="cal-week-body">
                {ms.map(m => (
                  <div key={m.id} className="cal-event cal-event-block" title={m.title}>{m.title}</div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // ── Calendar: Day View ─────────────────────────────────────────────────────
  const DayView = () => {
    const ms = missions.filter(m => sameDay(new Date(m.createdAt), calDate));
    const HOURS = Array.from({ length: 24 }, (_, i) => i);
    const isT = sameDay(calDate, today);
    return (
      <div className="cal-day-view">
        <div className="cal-day-banner">
          <div className={`cal-day-banner-num${isT ? " today" : ""}`}>{calDate.getDate()}</div>
          <div className="cal-day-banner-info">
            <span className="cal-day-banner-dow">{DAYS_SHORT[calDate.getDay()]}</span>
            <span className="cal-day-banner-month">{MONTHS[calDate.getMonth()]} {calDate.getFullYear()}</span>
            {ms.length > 0 && <span className="cal-day-banner-count">{ms.length} mission{ms.length !== 1 ? "s" : ""}</span>}
          </div>
        </div>
        <div className="cal-day-scroll">
          {HOURS.map(h => (
            <div key={h} className="cal-hour-row">
              <span className="cal-hour-label">{h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`}</span>
              <div className="cal-hour-slot">
                {ms.filter(m => new Date(m.createdAt).getHours() === h).map(m => (
                  <div key={m.id} className="cal-event cal-event-block">{m.title}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // ── Calendar: Year View ────────────────────────────────────────────────────
  const YearView = () => {
    const y = calDate.getFullYear();
    return (
      <div className="cal-year-grid">
        {MONTHS.map((name, mi) => {
          const firstDay   = new Date(y, mi, 1).getDay();
          const daysInMonth = new Date(y, mi + 1, 0).getDate();
          const byDay = missionsByDay(y, mi);
          return (
            <div key={mi} className="cal-year-month" onClick={() => { setCalDate(new Date(y, mi, 1)); setCalView("month"); }}>
              <div className="cal-year-month-name">{name}</div>
              <div className="cal-year-mini-grid">
                {DAYS_LETTER.map((d, i) => <div key={i} className="cal-year-dow">{d}</div>)}
                {Array.from({ length: firstDay }).map((_, i) => <div key={`g${i}`} />)}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1;
                  const isT = today.getDate() === day && today.getMonth() === mi && today.getFullYear() === y;
                  const hasM = (byDay[day.toString()]?.length ?? 0) > 0;
                  return (
                    <div key={day} className={`cal-year-cell${isT ? " is-today" : ""}${hasM ? " has-event" : ""}`}>{day}</div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="notes-shell">
      {/* Tab bar */}
      <div className="notes-tabbar">
        {([["notes", <StickyNote size={13} />, "Notes"], ["todos", <ListTodo size={13} />, "To-Do"], ["calendar", <CalendarDays size={13} />, "Calendar"]] as const).map(([id, icon, label]) => (
          <button key={id} className={`notes-tab${tab === id ? " active" : ""}`} onClick={() => setTab(id as Tab)}>
            {icon} {label}
          </button>
        ))}
      </div>

      {/* ── NOTES TAB ──────────────────────────────────────────────────────── */}
      {tab === "notes" && (
        <div className="notes-split">
          <aside className="notes-sidebar">
            <div className="notes-sidebar-head">
              <span className="notes-sidebar-label">Notes · {notes.length}</span>
              <button className="notes-new-btn" onClick={newNote} title="New note"><Plus size={13} /></button>
            </div>
            <div className="notes-list">
              {notes.length === 0 && <p className="notes-empty-msg">No notes yet.</p>}
              {notes.map(n => (
                <div key={n.id} className={`notes-list-row${n.id === activeNote ? " active" : ""}`} onClick={() => setActive(n.id)}>
                  <div className="notes-list-title">{n.title || "Untitled"}</div>
                  <div className="notes-list-date">{new Date(n.createdAt).toLocaleDateString("default",{month:"short",day:"numeric"})}</div>
                  <button className="notes-list-del" onClick={e => delNote(n.id, e)}><Trash2 size={10} /></button>
                </div>
              ))}
            </div>
          </aside>
          <div className="notes-editor">
            {!note ? (
              <div className="notes-editor-empty">
                <div className="notes-editor-empty-glyph">✎</div>
                <p className="notes-editor-empty-title">No note selected</p>
                <button className="btn btn-primary sm" onClick={newNote}><Plus size={12} /> New note</button>
              </div>
            ) : (
              <>
                <div className="notes-editor-head">
                  <input
                    className="notes-title-input"
                    value={note.title}
                    onChange={e => patchNote(note.id, { title: e.target.value })}
                    placeholder="Note title"
                  />
                  <span className="notes-date-chip">{new Date(note.createdAt).toLocaleDateString("default",{month:"long",day:"numeric",year:"numeric"})}</span>
                </div>
                <textarea
                  className="notes-body-textarea"
                  value={note.content}
                  placeholder="Start writing…"
                  onChange={e => patchNote(note.id, { content: e.target.value })}
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* ── TODOS TAB ──────────────────────────────────────────────────────── */}
      {tab === "todos" && (
        <div className="todos-shell">
          {/* Compose bar */}
          <div className="todos-compose">
            <div className="todos-priority-dots">
              {(["high","medium","low"] as Priority[]).map(p => (
                <button
                  key={p}
                  className={`todo-priority-dot${todoPriority === p ? " active" : ""}`}
                  style={{ "--dot-color": PRIORITY_META[p].color } as React.CSSProperties}
                  onClick={() => setPriority(p)}
                  title={PRIORITY_META[p].label}
                />
              ))}
            </div>
            <input
              ref={todoInputRef}
              className="todos-input"
              placeholder="Add a task…  press Enter"
              value={todoInput}
              onChange={e => setTodoInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") addTodo(); }}
            />
            <button className="todos-add-btn" onClick={addTodo} disabled={!todoInput.trim()}>
              <Plus size={15} />
            </button>
          </div>

          {/* Stats strip */}
          {todos.length > 0 && (
            <div className="todos-stats">
              <span className="todos-stat"><span className="todos-stat-num">{todos.length}</span> total</span>
              <span className="todos-stat-sep" />
              <span className="todos-stat"><span className="todos-stat-num">{completed.length}</span> done</span>
              <span className="todos-stat-sep" />
              <span className="todos-stat"><span className="todos-stat-num">{pending.length}</span> left</span>
              {completed.length > 0 && (
                <button className="todos-clear-btn" onClick={clearDone}>Clear done</button>
              )}
              {/* Progress bar */}
              <div className="todos-progress-wrap">
                <div className="todos-progress-bar" style={{ width: `${todos.length ? (completed.length / todos.length) * 100 : 0}%` }} />
              </div>
            </div>
          )}

          {/* Empty */}
          {todos.length === 0 && (
            <div className="todos-empty">
              <div className="todos-empty-glyph">✓</div>
              <p>All clear. Add a task above.</p>
            </div>
          )}

          {/* Pending tasks */}
          <div className="todos-list">
            {pending.map((t, idx) => (
              <div key={t.id} className="todo-row" style={{ animationDelay: `${idx * 30}ms` }}>
                <button className="todo-check-btn" onClick={() => toggleTodo(t.id)}>
                  <Circle size={17} style={{ color: PRIORITY_META[t.priority].color, opacity: 0.7 }} />
                </button>
                <div className="todo-priority-bar" style={{ background: PRIORITY_META[t.priority].color }} />
                <span className="todo-text">{t.text}</span>
                <span className="todo-priority-label" style={{ color: PRIORITY_META[t.priority].color }}>{PRIORITY_META[t.priority].label}</span>
                <button className="todo-del-btn" onClick={() => delTodo(t.id)}><Trash2 size={12} /></button>
              </div>
            ))}
          </div>

          {/* Completed tasks */}
          {completed.length > 0 && (
            <div className="todos-done-section">
              <div className="todos-done-head">Completed · {completed.length}</div>
              {completed.map(t => (
                <div key={t.id} className="todo-row todo-row-done">
                  <button className="todo-check-btn done" onClick={() => toggleTodo(t.id)}>
                    <Check size={13} />
                  </button>
                  <div className="todo-priority-bar" style={{ background: "var(--line)" }} />
                  <span className="todo-text done">{t.text}</span>
                  <button className="todo-del-btn" onClick={() => delTodo(t.id)}><Trash2 size={12} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── CALENDAR TAB ───────────────────────────────────────────────────── */}
      {tab === "calendar" && (
        <div className="cal-shell">
          {/* Calendar toolbar */}
          <div className="cal-toolbar">
            <div className="cal-nav">
              <button className="cal-nav-btn" onClick={() => navCal(-1)}><ChevronLeft size={15} /></button>
              <h2 className="cal-nav-title">{headerLabel()}</h2>
              <button className="cal-nav-btn" onClick={() => navCal(1)}><ChevronRight size={15} /></button>
              <button className="cal-today-btn" onClick={() => setCalDate(new Date())}>Today</button>
            </div>
            <div className="cal-view-switcher">
              {(["day","week","month","year"] as CalView[]).map(v => (
                <button key={v} className={`cal-view-btn${calView === v ? " active" : ""}`} onClick={() => setCalView(v)}>
                  {v.charAt(0).toUpperCase() + v.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Calendar view */}
          <div className="cal-content">
            {calView === "month" && <MonthView />}
            {calView === "week"  && <WeekView />}
            {calView === "day"   && <DayView />}
            {calView === "year"  && <YearView />}
          </div>
        </div>
      )}
    </div>
  );
}
