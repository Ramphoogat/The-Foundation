import { useEffect, useMemo, useState } from "react";
import { X, Search, Pencil, RotateCcw, Save, Loader2, Wrench, Plus } from "lucide-react";
import type { Agent, Division } from "@founder/shared";
import { api } from "./api";
import { Markdown } from "./markdown";
import { notifSuccess, notifInfo } from "./notif";

const TOOL_OPTIONS: { name: string; label: string; desc: string }[] = [
  { name: "web_search",      label: "Web Search",      desc: "Search the web (Brave API key required)" },
  { name: "web_fetch",       label: "Web Fetch",       desc: "Read any URL as text" },
  { name: "firecrawl_scrape", label: "Firecrawl",      desc: "Scrape a URL into clean Markdown (Firecrawl API key required)" },
  { name: "http_request",    label: "HTTP Request",    desc: "Call external APIs" },
  { name: "code_exec",    label: "Code Exec",      desc: "Run sandboxed JavaScript" },
  { name: "sandbox_exec", label: "Secure Runtime", desc: "Run Python, Node, packages, and servers in an E2B micro-VM" },
  { name: "git_lifecycle", label: "Git Lifecycle", desc: "Clone, branch, test, commit, push, patch, and open pull requests" },
  { name: "browser_control", label: "Browser Control", desc: "Navigate, click, fill, download, and screenshot with Playwright" },
  { name: "desktop_control", label: "Desktop Control", desc: "Mouse, keyboard, OCR, and screenshots in an isolated Linux desktop" },
  { name: "gateway_send", label: "Gateway Send", desc: "Send via configured Slack, SMS, Discord, Telegram, or Home Assistant" },
  { name: "read_file",    label: "Read File",      desc: "Read from mission workspace" },
  { name: "write_file",   label: "Write File",     desc: "Write to mission workspace" },
];

// Browse the full roster of agency-agents, grouped by division. Click an agent to read its full
// persona document, edit it, or restore the original file contents if an edit went wrong.

export function Roster({
  agents,
  divisions,
  onClose,
  onAgentsChanged,
}: {
  agents: Agent[];
  divisions: Division[];
  onClose: () => void;
  onAgentsChanged: () => void;
}) {
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const grouped = useMemo(() => {
    const term = q.trim().toLowerCase();
    const filtered = term
      ? agents.filter(
          (a) =>
            a.name.toLowerCase().includes(term) ||
            a.description.toLowerCase().includes(term) ||
            a.vibe.toLowerCase().includes(term),
        )
      : agents;
    const map = new Map<string, Agent[]>();
    for (const a of filtered) (map.get(a.division) ?? map.set(a.division, []).get(a.division)!).push(a);
    return map;
  }, [agents, q]);

  const divLabel = (id: string) => divisions.find((d) => d.id === id)?.label ?? id;
  const divColor = (id: string) => divisions.find((d) => d.id === id)?.color ?? "#888";

  return (
    <div className="overlay" onClick={onClose}>
      <div className="roster" onClick={(e) => e.stopPropagation()}>
        <div className="roster-head">
          <h3>The Roster</h3>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <div className="roster-search">
              <Search size={14} color="var(--paper-faint)" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`Search ${agents.length} agents…`}
              />
            </div>
            <button
              className="btn btn-primary sm"
              onClick={() => setCreating(true)}
              style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}
            >
              <Plus size={13} /> New Agent
            </button>
            <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
          </div>
        </div>
        <div className="roster-body">
          {[...grouped.entries()].map(([div, list]) => (
            <div className="div-group" key={div}>
              <div className="div-label" style={{ color: divColor(div) }}>
                <span className="dot" style={{ color: divColor(div), boxShadow: `0 0 8px ${divColor(div)}` }} />
                {divLabel(div)} · {list.length}
              </div>
              <div className="agent-grid">
                {list.map((a) => (
                  <button className="agent-cell" key={a.id} onClick={() => setOpenId(a.id)}>
                    {a.avatarUrl
                      ? <img src={a.avatarUrl} alt={a.name} className="aem agent-avatar-img" />
                      : <span className="aem">{a.emoji}</span>}
                    <div style={{ minWidth: 0 }}>
                      <div className="an">{a.name}{a.edited && <span className="edited-dot" title="Edited">●</span>}</div>
                      <div className="av">{a.vibe || a.description}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {grouped.size === 0 && <p style={{ color: "var(--paper-dim)", padding: 20 }}>No agents match "{q}".</p>}
        </div>
      </div>

      {openId && (
        <AgentDoc
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={onAgentsChanged}
        />
      )}

      {creating && (
        <CreateAgentModal
          divisions={divisions}
          onClose={() => setCreating(false)}
          onCreated={(agent) => {
            setCreating(false);
            onAgentsChanged();
            setOpenId(agent.id);
          }}
        />
      )}
    </div>
  );
}

const NEW_DIV_SENTINEL = "__new__";

function CreateAgentModal({
  divisions,
  onClose,
  onCreated,
}: {
  divisions: Division[];
  onClose: () => void;
  onCreated: (agent: Agent) => void;
}) {
  // identity
  const [emoji, setEmoji]           = useState("🤖");
  const [editingEmoji, setEditingEmoji] = useState(false);
  const [avatarUrl, setAvatarUrl]   = useState("");
  const [name, setName]             = useState("");

  // division
  const [divSelect, setDivSelect]   = useState(divisions[0]?.id ?? "");
  const [newDivName, setNewDivName] = useState("");
  const [newDivColor, setNewDivColor] = useState("#6366f1");
  const isNewDiv = divSelect === NEW_DIV_SENTINEL;
  const effectiveDivId = isNewDiv
    ? newDivName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    : divSelect;

  // content
  const [vibe, setVibe]             = useState("");
  const [description, setDescription] = useState("");
  const [persona, setPersona]       = useState("");

  // tools
  const [tools, setTools]           = useState<string[]>([]);
  const [customTools, setCustomTools] = useState<string[]>([]);
  const [newToolId, setNewToolId]   = useState("");

  // state
  const [busy, setBusy]             = useState(false);
  const [error, setError]           = useState<string | null>(null);

  const toggleTool = (toolName: string, checked: boolean) =>
    setTools((t) => checked ? [...t, toolName] : t.filter((n) => n !== toolName));

  const addCustomTool = () => {
    const id = newToolId.trim().toLowerCase().replace(/\s+/g, "_");
    if (!id || customTools.includes(id)) return;
    setCustomTools((ct) => [...ct, id]);
    setTools((t) => [...t, id]);
    setNewToolId("");
  };

  const removeCustomTool = (id: string) => {
    setCustomTools((ct) => ct.filter((t) => t !== id));
    setTools((t) => t.filter((n) => n !== id));
  };

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError("Agent name is required.");
    if (!effectiveDivId) return setError("Division is required.");
    if (isNewDiv && !newDivName.trim()) return setError("New division name is required.");
    setBusy(true);
    try {
      const agent = await api.createAgent({
        name: name.trim(),
        division: effectiveDivId,
        divisionLabel: isNewDiv ? newDivName.trim() : undefined,
        divisionColor: isNewDiv ? newDivColor : undefined,
        emoji: emoji.trim() || "🤖",
        vibe: vibe.trim(),
        description: description.trim(),
        persona: persona.trim(),
        tools: tools.length ? tools : undefined,
        avatarUrl: avatarUrl.trim() || undefined,
      });
      notifSuccess("Agent created", agent.name);
      onCreated(agent);
    } catch (e: any) {
      setError(e?.message ?? "Failed to create agent.");
    } finally {
      setBusy(false);
    }
  };

  const avatarPreview = avatarUrl.trim();

  return (
    <div className="overlay" onClick={onClose} style={{ zIndex: 60 }}>
      <div
        className="roster"
        style={{ width: "min(760px, 100%)", maxHeight: "92vh", display: "flex", flexDirection: "column" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── header ── */}
        <div className="roster-head">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Plus size={16} /> New Agent
          </h3>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-primary sm" onClick={save} disabled={busy || !name.trim() || !effectiveDivId}>
              {busy ? <Loader2 size={13} className="spin" /> : <><Save size={13} /> Create</>}
            </button>
            <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
          </div>
        </div>

        {/* ── scrollable body ── */}
        <div className="roster-body" style={{ flex: 1, overflowY: "auto" }}>
          <div className="agent-edit">

            {/* ── Identity row ── */}
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start", marginBottom: 4 }}>

              {/* Avatar / emoji preview */}
              <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <div
                  onClick={() => { if (!avatarPreview) setEditingEmoji((v) => !v); }}
                  title={avatarPreview ? "Avatar image" : "Click to edit emoji"}
                  style={{
                    width: 72, height: 72, borderRadius: "50%",
                    border: "1px solid var(--line-soft)", background: "var(--ink-800)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 34, cursor: avatarPreview ? "default" : "pointer",
                    overflow: "hidden", flexShrink: 0, userSelect: "none",
                  }}
                >
                  {avatarPreview
                    ? <img src={avatarPreview} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                    : (emoji || "🤖")}
                </div>
                {!avatarPreview && (
                  editingEmoji
                    ? <input
                        autoFocus
                        className="text-in"
                        value={emoji}
                        onChange={(e) => setEmoji(e.target.value)}
                        onBlur={() => setEditingEmoji(false)}
                        maxLength={4}
                        style={{ width: 72, textAlign: "center", fontSize: 18, padding: "4px 6px" }}
                      />
                    : <span style={{ fontSize: 10, color: "var(--paper-faint)", cursor: "pointer" }} onClick={() => setEditingEmoji(true)}>edit emoji</span>
                )}
              </div>

              {/* Name + Division stacked */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="field" style={{ margin: "0 0 10px" }}>
                  <span>Name <span style={{ color: "var(--danger)" }}>*</span></span>
                  <input className="text-in" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Data Analyst" />
                </label>

                <div className="field" style={{ margin: 0 }}>
                  <span>Division <span style={{ color: "var(--danger)" }}>*</span></span>
                  <select className="select" value={divSelect} onChange={(e) => setDivSelect(e.target.value)}>
                    {divisions.map((d) => (
                      <option key={d.id} value={d.id}>{d.label}</option>
                    ))}
                    <option disabled>──────────</option>
                    <option value={NEW_DIV_SENTINEL}>＋ New division…</option>
                  </select>

                  {/* New division fields */}
                  {isNewDiv && (
                    <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
                      <input
                        autoFocus
                        className="text-in"
                        style={{ flex: 1, minWidth: 0 }}
                        value={newDivName}
                        onChange={(e) => setNewDivName(e.target.value)}
                        placeholder="Division name, e.g. Research"
                      />
                      <input
                        type="color"
                        value={newDivColor}
                        onChange={(e) => setNewDivColor(e.target.value)}
                        title="Division colour"
                        style={{ width: 38, height: 36, borderRadius: 6, border: "1px solid var(--line-soft)", cursor: "pointer", padding: 2, background: "var(--ink-800)", flexShrink: 0 }}
                      />
                      <span style={{ fontSize: 11, color: "var(--paper-faint)", whiteSpace: "nowrap" }}>id: {effectiveDivId || "…"}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ── Avatar URL ── */}
            <label className="field">
              <span>Avatar image URL <span style={{ color: "var(--paper-faint)", fontWeight: 400 }}>(optional — replaces emoji above)</span></span>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  className="text-in"
                  style={{ flex: 1, minWidth: 0 }}
                  placeholder="https://example.com/avatar.jpg"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  spellCheck={false}
                />
                {avatarPreview && (
                  <img
                    src={avatarPreview} alt=""
                    style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--line-soft)", flexShrink: 0 }}
                    onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                  />
                )}
                {avatarPreview && (
                  <button className="icon-btn" title="Clear avatar URL" onClick={() => setAvatarUrl("")} style={{ width: 28, height: 28 }}>
                    <X size={12} />
                  </button>
                )}
              </div>
            </label>

            {/* ── Vibe ── */}
            <label className="field">
              <span>Vibe <span style={{ color: "var(--paper-faint)", fontWeight: 400 }}>(tagline shown on the agent card)</span></span>
              <input className="text-in" value={vibe} onChange={(e) => setVibe(e.target.value)} placeholder="e.g. Turns raw numbers into clear decisions." />
            </label>

            {/* ── Description ── */}
            <label className="field">
              <span>Description</span>
              <textarea className="text-in area" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this agent does and when to use it." />
            </label>

            {/* ── Persona ── */}
            <label className="field">
              <span>Persona / system prompt</span>
              <textarea
                className="text-in area mono"
                rows={12}
                value={persona}
                onChange={(e) => setPersona(e.target.value)}
                placeholder={"You are [Name], a specialist in…\n\nDescribe the agent's role, style, output format, and any constraints here."}
              />
            </label>

            {/* ── Tools ── */}
            <div className="field">
              <span><Wrench size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />Tools</span>
              <div className="agent-tool-grid">
                {[...TOOL_OPTIONS, ...customTools.map((id) => ({ name: id, label: id, desc: "Custom tool" }))].map((t) => {
                  const enabled = tools.includes(t.name);
                  const isCustom = customTools.includes(t.name);
                  return (
                    <label key={t.name} className={`agent-tool-check ${enabled ? "on" : ""}`} title={t.desc}
                      style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <input type="checkbox" checked={enabled} onChange={(e) => toggleTool(t.name, e.target.checked)} />
                      <span style={{ flex: 1 }}>{t.label}</span>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); removeCustomTool(t.name); }}
                          style={{ background: "none", border: "none", cursor: "pointer", color: "var(--paper-faint)", padding: 0, lineHeight: 1, fontSize: 11 }}
                          title="Remove custom tool"
                        >✕</button>
                      )}
                    </label>
                  );
                })}
              </div>

              {/* Add custom tool */}
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input
                  className="text-in"
                  style={{ flex: 1, fontSize: 12 }}
                  value={newToolId}
                  onChange={(e) => setNewToolId(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomTool(); } }}
                  placeholder="custom_tool_id  — press Enter or +"
                />
                <button
                  className="btn btn-ghost sm"
                  type="button"
                  onClick={addCustomTool}
                  disabled={!newToolId.trim()}
                  style={{ display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}
                >
                  <Plus size={12} /> Add tool
                </button>
              </div>
              <div className="agent-tool-hint">Tools must also be enabled globally in Settings → Tools.</div>
            </div>

            {/* ── Error ── */}
            {error && (
              <div style={{
                fontSize: 12, color: "var(--danger)",
                background: "color-mix(in srgb, var(--danger) 10%, transparent)",
                border: "1px solid color-mix(in srgb, var(--danger) 30%, transparent)",
                borderRadius: 6, padding: "7px 10px",
              }}>
                {error}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AgentDoc({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<Agent>>({});
  const [busy, setBusy] = useState(false);

  // Load full persona on open.
  useEffect(() => {
    api.agent(id).then((a) => { setAgent(a); setDraft(a); }).catch(() => {});
  }, [id]);

  const save = async () => {
    setBusy(true);
    try {
      const a = await api.editAgent(id, {
        name: draft.name,
        description: draft.description,
        vibe: draft.vibe,
        emoji: draft.emoji,
        persona: draft.persona,
        tools: draft.tools,
        avatarUrl: draft.avatarUrl,
      });
      setAgent(a);
      setDraft(a);
      setEditing(false);
      notifSuccess("Agent saved", a.name);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!confirm("Restore this agent to its original file contents? Your edits will be discarded.")) return;
    setBusy(true);
    try {
      const a = await api.restoreAgent(id);
      setAgent(a);
      setDraft(a);
      setEditing(false);
      notifInfo("Agent restored", a.name);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose} style={{ zIndex: 60 }}>
      <div className="roster" style={{ width: "min(820px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="roster-head">
          <h3>
            {agent?.avatarUrl
              ? <img src={agent.avatarUrl} alt={agent.name} style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover", verticalAlign: "middle", marginRight: 6 }} />
              : agent ? `${agent.emoji} ` : ""}
            {agent ? agent.name : "Loading…"}
            {agent?.edited && <span className="edited-badge">edited</span>}
          </h3>
          <div style={{ display: "flex", gap: 8 }}>
            {agent?.edited && (
              <button className="btn btn-ghost sm" disabled={busy} onClick={restore} title="Restore original file">
                <RotateCcw size={13} /> Restore
              </button>
            )}
            {!editing ? (
              <button className="btn btn-ghost sm" onClick={() => setEditing(true)} disabled={!agent}><Pencil size={13} /> Edit</button>
            ) : (
              <button className="btn btn-primary sm" disabled={busy} onClick={save}>
                {busy ? <Loader2 size={13} className="spin" /> : <Save size={13} />} Save
              </button>
            )}
            <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
          </div>
        </div>
        <div className="roster-body">
          {!agent ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 40 }}><Loader2 className="spin" /></div>
          ) : editing ? (
            <div className="agent-edit">
              <div className="mem-row" style={{ gridTemplateColumns: "80px 1fr" }}>
                <label className="field"><span>Emoji</span>
                  <input className="text-in" value={draft.emoji ?? ""} onChange={(e) => setDraft((d) => ({ ...d, emoji: e.target.value }))} />
                </label>
                <label className="field"><span>Name</span>
                  <input className="text-in" value={draft.name ?? ""} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
                </label>
              </div>
              <label className="field">
                <span>Avatar image URL <span style={{ color: "var(--paper-faint)", fontWeight: 400 }}>(optional — replaces emoji)</span></span>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input className="text-in" style={{ flex: 1 }} placeholder="https://example.com/avatar.jpg" value={draft.avatarUrl ?? ""} onChange={(e) => setDraft((d) => ({ ...d, avatarUrl: e.target.value }))} />
                  {draft.avatarUrl && <img src={draft.avatarUrl} alt="" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--line-soft)", flexShrink: 0 }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                </div>
              </label>
              <label className="field"><span>Vibe</span>
                <input className="text-in" value={draft.vibe ?? ""} onChange={(e) => setDraft((d) => ({ ...d, vibe: e.target.value }))} />
              </label>
              <label className="field"><span>Description</span>
                <textarea className="text-in area" rows={2} value={draft.description ?? ""} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} />
              </label>
              <label className="field"><span>Persona / system prompt</span>
                <textarea className="text-in area mono" rows={20} value={draft.persona ?? ""} onChange={(e) => setDraft((d) => ({ ...d, persona: e.target.value }))} />
              </label>
              <div className="field">
                <span><Wrench size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />Tools</span>
                <div className="agent-tool-grid">
                  {TOOL_OPTIONS.map((t) => {
                    const enabled = (draft.tools ?? []).includes(t.name);
                    return (
                      <label key={t.name} className={`agent-tool-check ${enabled ? "on" : ""}`} title={t.desc}>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              tools: e.target.checked
                                ? [...(d.tools ?? []), t.name]
                                : (d.tools ?? []).filter((n) => n !== t.name),
                            }))
                          }
                        />
                        {t.label}
                      </label>
                    );
                  })}
                </div>
                <div className="agent-tool-hint">
                  Tools must also be enabled globally in Settings → Tools.
                </div>
              </div>
            </div>
          ) : (
            <div>
              <p className="agent-doc-vibe">{agent.vibe}</p>
              <p className="agent-doc-desc">{agent.description}</p>
              {agent.tools && agent.tools.length > 0 && (
                <div className="agent-tool-badges">
                  <Wrench size={11} style={{ color: "var(--paper-faint)", flexShrink: 0 }} />
                  {agent.tools.map((t) => {
                    const meta = TOOL_OPTIONS.find((o) => o.name === t);
                    return (
                      <span key={t} className="agent-tool-badge" title={meta?.desc}>
                        {meta?.label ?? t}
                      </span>
                    );
                  })}
                </div>
              )}
              <div className="agent-doc-persona">
                <Markdown text={agent.persona} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
