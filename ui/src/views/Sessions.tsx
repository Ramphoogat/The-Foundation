import { useEffect, useRef, useState } from "react";
import { Layers, Plus, Trash2, Check, ArrowRight, Pencil, X, AlertTriangle } from "lucide-react";
import { api } from "../api";
import type { Session } from "@founder/shared";
import type { Runtime } from "../App";

export function SessionsView({ rt }: { rt: Runtime }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const editRef = useRef<HTMLInputElement>(null);

  useEffect(() => { rt.refreshSessions(); }, []);
  useEffect(() => { if (editingId) editRef.current?.focus(); }, [editingId]);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const s = await api.createSession(name.trim());
      setName("");
      await rt.refreshSessions();
      rt.setActiveSessionId(s.id);
      rt.goSection("missions");
    } finally {
      setBusy(false);
    }
  };

  const startRename = (s: Session) => {
    setEditingId(s.id);
    setEditName(s.name);
  };

  const commitRename = async (id: string) => {
    const trimmed = editName.trim();
    if (!trimmed) { setEditingId(null); return; }
    try {
      await api.renameSession(id, trimmed);
      await rt.refreshSessions();
    } finally {
      setEditingId(null);
    }
  };

  const remove = async (id: string, n: string) => {
    if (!confirm(`Delete workspace "${n}" and all its missions?`)) return;
    await api.deleteSession(id);
    if (rt.activeSessionId === id) rt.setActiveSessionId("default");
    rt.refreshSessions();
  };

  const deleteAll = async () => {
    await api.deleteAllSessions();
    setConfirmDeleteAll(false);
    await rt.refreshSessions();
    rt.setActiveSessionId("default");
    rt.goSection("missions");
  };

  const open = (id: string) => {
    rt.setActiveSessionId(id);
    rt.goSection("missions");
  };

  return (
    <div className="page page-scroll">
      <header className="page-head">
        <div className="page-head-row">
          <div>
            <h2><Layers size={18} /> Sessions</h2>
            <p>Each session is a separate workspace — its own company, missions, and crew.</p>
          </div>
          <div className="page-actions">
            <button className="btn btn-ghost sm danger-btn" onClick={() => setConfirmDeleteAll(true)}>
              <Trash2 size={14} /> Delete All
            </button>
          </div>
        </div>
      </header>

      {/* Delete-all confirmation banner */}
      {confirmDeleteAll && (
        <div className="danger-confirm">
          <AlertTriangle size={16} />
          <span>This will permanently delete <strong>all workspaces and every mission</strong> inside them. A fresh default workspace will be created.</span>
          <button className="btn btn-danger sm" onClick={deleteAll}>Yes, delete everything</button>
          <button className="btn btn-ghost sm" onClick={() => setConfirmDeleteAll(false)}>Cancel</button>
        </div>
      )}

      <div className="session-form">
        <input
          className="text-in"
          placeholder="New workspace name — e.g. Acme Coffee Co."
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && create()}
        />
        <button className="btn btn-primary" disabled={busy || !name.trim()} onClick={create}>
          <Plus size={15} /> Create
        </button>
      </div>

      <div className="session-grid">
        {rt.sessions.map((s) => {
          const active = s.id === rt.activeSessionId;
          const isEditing = editingId === s.id;
          return (
            <div className={`session-card ${active ? "active" : ""}`} key={s.id}>
              <div className="session-card-top">
                <div className="session-avatar">{s.name.slice(0, 1).toUpperCase()}</div>
                {active && <span className="session-active"><Check size={12} /> active</span>}
              </div>

              {/* Inline rename or static name */}
              {isEditing ? (
                <div className="session-rename-row">
                  <input
                    ref={editRef}
                    className="text-in sm"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(s.id);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                  />
                  <button className="icon-btn sm" title="Save name" onClick={() => commitRename(s.id)}><Check size={13} /></button>
                  <button className="icon-btn sm" title="Cancel" onClick={() => setEditingId(null)}><X size={13} /></button>
                </div>
              ) : (
                <div className="session-name-row">
                  <span className="session-name">{s.name}</span>
                  <button className="icon-btn sm ghost" title="Rename workspace" onClick={() => startRename(s)}>
                    <Pencil size={12} />
                  </button>
                </div>
              )}

              <div className="session-meta">Created {new Date(s.createdAt).toLocaleDateString()}</div>
              <div className="session-actions">
                <button className="btn btn-ghost sm" onClick={() => open(s.id)}>
                  Open <ArrowRight size={13} />
                </button>
                {s.id !== "default" && (
                  <button className="icon-btn sm" title="Delete workspace" onClick={() => remove(s.id, s.name)}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
