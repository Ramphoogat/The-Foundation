import { useCallback, useEffect, useRef, useState } from "react";
import { Brain, Trash2, Plus, Loader2, Search, Sparkles, X, ExternalLink, Network, AlertTriangle } from "lucide-react";
import type { Agent, EntityType, KnowledgeEdge, KnowledgeNode, MemoryNote, MemoryTier } from "@founder/shared";
import { api } from "../api";

// ── tier metadata ────────────────────────────────────────────────────────────

const TIERS: { id: MemoryTier; label: string; color: string; desc: string }[] = [
  { id: "episodic",   label: "Episodic",   color: "#818cf8", desc: "What happened — outcomes, mistakes, execution history" },
  { id: "semantic",   label: "Semantic",   color: "#34d399", desc: "Domain facts — technical details, business rules, entities" },
  { id: "procedural", label: "Procedural", color: "#fb923c", desc: "How to do things — reusable patterns and workflows" },
  { id: "preference", label: "Preference", color: "#f472b6", desc: "User/team preferences — stack, style, tone, constraints" },
];

const TIER_MAP = new Map(TIERS.map((t) => [t.id, t]));

function TierBadge({ tier }: { tier?: MemoryTier }) {
  const meta = TIER_MAP.get(tier ?? "semantic");
  return (
    <span style={{
      fontSize: 10, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase",
      color: meta?.color ?? "var(--paper-faint)",
      background: `${meta?.color ?? "#888"}1a`,
      border: `1px solid ${meta?.color ?? "#888"}44`,
      borderRadius: 4, padding: "1px 6px",
    }}>
      {meta?.label ?? "Memory"}
    </span>
  );
}

function ImportanceBar({ importance }: { importance?: number }) {
  const pct = Math.round((importance ?? 0.5) * 100);
  const color = pct >= 75 ? "#f87171" : pct >= 50 ? "#fb923c" : "#60a5fa";
  return (
    <div title={`Importance: ${pct}%`} style={{ display: "flex", alignItems: "center", gap: 5 }}>
      <div style={{ width: 48, height: 4, background: "var(--ink-700)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 2 }} />
      </div>
      <span style={{ fontSize: 10, color: "var(--paper-faint)" }}>{pct}%</span>
    </div>
  );
}

// ── component ────────────────────────────────────────────────────────────────

export function MemoryView({ agents }: { agents: Agent[] }) {
  const [tab, setTab] = useState<"notes" | "graph">("notes");
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className="mem-tab-bar">
        <button className={`mem-tab ${tab === "notes" ? "active" : ""}`} onClick={() => setTab("notes")}>
          <Brain size={12} /> Memory Notes
        </button>
        <button className={`mem-tab ${tab === "graph" ? "active" : ""}`} onClick={() => setTab("graph")}>
          <Network size={12} /> Knowledge Graph
        </button>
      </div>
      {tab === "notes" ? <MemoryNotesView agents={agents} /> : <KnowledgeGraphView />}
    </div>
  );
}

function MemoryNotesView({ agents }: { agents: Agent[] }) {
  const [notes, setNotes]         = useState<MemoryNote[]>([]);
  const [scope, setScope]         = useState("global");
  const [title, setTitle]         = useState("");
  const [content, setContent]     = useState("");
  const [tier, setTier]           = useState<MemoryTier>("semantic");
  const [importance, setImportance] = useState(0.5);
  const [busy, setBusy]           = useState(false);
  const [scopeFilter, setScopeFilter] = useState("all");
  const [tierFilter, setTierFilter]   = useState<MemoryTier | "all">("all");
  const [searchQ, setSearchQ]     = useState("");
  const [searching, setSearching] = useState(false);
  const searchTimer               = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = () => api.memories().then(setNotes).catch(() => {});
  useEffect(() => { refresh(); }, []);

  // Debounced search — falls back to full list when query is empty.
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!searchQ.trim()) { refresh(); return; }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try { setNotes(await api.searchMemories(searchQ, 100)); }
      catch { /* ignore */ }
      finally { setSearching(false); }
    }, 280);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [searchQ]);

  const add = async () => {
    if (!title.trim() || !content.trim()) return;
    setBusy(true);
    try {
      await api.addMemory({ scope, title: title.trim(), content: content.trim(), tier, importance });
      setTitle(""); setContent("");
      refresh();
    } finally { setBusy(false); }
  };

  const remove = useCallback(async (id: string) => {
    await api.deleteMemory(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const agentName  = (id: string) => (agents as Agent[]).find((a) => a.id === id)?.name ?? id;
  const agentEmoji = (id: string) => (agents as Agent[]).find((a) => a.id === id)?.emoji ?? "🤖";

  // Apply scope + tier filters (search already handled server-side via debounce).
  const filtered = notes.filter((n) => {
    if (scopeFilter !== "all" && n.scope !== scopeFilter) return false;
    if (tierFilter !== "all" && (n.tier ?? "semantic") !== tierFilter) return false;
    return true;
  });

  const scopeCounts = notes.reduce<Record<string, number>>((acc, n) => {
    acc[n.scope] = (acc[n.scope] ?? 0) + 1;
    return acc;
  }, {});

  const tierCounts = notes.reduce<Record<string, number>>((acc, n) => {
    const t = n.tier ?? "semantic";
    acc[t] = (acc[t] ?? 0) + 1;
    return acc;
  }, {});

  const autoCount = notes.filter((n) => n.autoGenerated).length;

  return (
    <div className="page page-scroll">
      <header className="page-head">
        <h2><Brain size={18} /> Memory</h2>
        <p>
          {notes.length} {notes.length === 1 ? "note" : "notes"}
          {autoCount > 0 && <> · <Sparkles size={12} style={{ display: "inline", verticalAlign: "middle" }} /> {autoCount} auto-generated</>}.
          {" "}Durable context injected into agents at run time — most relevant notes are selected per task.
        </p>
      </header>

      <div className="mem-layout">
        {/* ── Left: form + filters ── */}
        <div className="mem-sidebar">
          <div className="mem-form-card">
            <div className="mem-section-head"><Plus size={12} /> New memory</div>
            <div className="mem-form-body">
              <label className="field">
                <span>Scope</span>
                <select className="select" value={scope} onChange={(e) => setScope(e.target.value)}>
                  <option value="global">🌐 Global (all agents)</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Tier</span>
                <select className="select" value={tier} onChange={(e) => setTier(e.target.value as MemoryTier)}>
                  {TIERS.map((t) => (
                    <option key={t.id} value={t.id}>{t.label} — {t.desc.split(" — ")[0]}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Title</span>
                <input
                  className="text-in"
                  placeholder="e.g. User prefers TypeScript strict mode"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); add(); } }}
                />
              </label>
              <label className="field">
                <span>Content</span>
                <textarea
                  className="text-in area"
                  placeholder="Concrete, specific detail — vague memories aren't useful."
                  value={content}
                  rows={4}
                  onChange={(e) => setContent(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Importance — {Math.round(importance * 100)}%</span>
                <input
                  type="range" min={0} max={1} step={0.05}
                  value={importance}
                  onChange={(e) => setImportance(Number(e.target.value))}
                  style={{ width: "100%", marginTop: 4 }}
                />
              </label>
              <button
                className="btn btn-primary"
                style={{ width: "100%", justifyContent: "center", marginTop: 6 }}
                disabled={busy || !title.trim() || !content.trim()}
                onClick={add}
              >
                {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />} Add memory
              </button>
            </div>
          </div>

          {/* Tier filter */}
          <div className="mem-filter-card">
            <div className="mem-section-head">Tier</div>
            <div className="mem-filter-list">
              <button
                className={`mem-filter-item ${tierFilter === "all" ? "active" : ""}`}
                onClick={() => setTierFilter("all")}
              >
                <span>All tiers</span>
                <span className="mem-filter-count">{notes.length}</span>
              </button>
              {TIERS.map((t) => tierCounts[t.id] > 0 && (
                <button
                  key={t.id}
                  className={`mem-filter-item ${tierFilter === t.id ? "active" : ""}`}
                  onClick={() => setTierFilter(t.id)}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: t.color, flexShrink: 0 }} />
                    {t.label}
                  </span>
                  <span className="mem-filter-count">{tierCounts[t.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Scope filter */}
          {notes.length > 0 && (
            <div className="mem-filter-card">
              <div className="mem-section-head">Scope</div>
              <div className="mem-filter-list">
                <button
                  className={`mem-filter-item ${scopeFilter === "all" ? "active" : ""}`}
                  onClick={() => setScopeFilter("all")}
                >
                  <span>All</span>
                  <span className="mem-filter-count">{notes.length}</span>
                </button>
                {Object.entries(scopeCounts)
                  .sort(([a], [b]) => {
                    if (a === "global") return -1;
                    if (b === "global") return 1;
                    return agentName(a).localeCompare(agentName(b));
                  })
                  .map(([s, count]) => (
                    <button
                      key={s}
                      className={`mem-filter-item ${scopeFilter === s ? "active" : ""}`}
                      onClick={() => setScopeFilter(s)}
                    >
                      <span>{s === "global" ? "🌐 Global" : `${agentEmoji(s)} ${agentName(s)}`}</span>
                      <span className="mem-filter-count">{count}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Right: search + notes ── */}
        <div className="mem-notes-area">
          {/* Search bar */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, position: "relative" }}>
            <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 8, padding: "7px 12px" }}>
              {searching ? <Loader2 size={14} className="spin" style={{ color: "var(--paper-faint)", flexShrink: 0 }} /> : <Search size={14} style={{ color: "var(--paper-faint)", flexShrink: 0 }} />}
              <input
                className="text-in"
                style={{ background: "none", border: "none", padding: 0, flex: 1, fontSize: 13 }}
                placeholder="Search memories by relevance…"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
              />
              {searchQ && (
                <button className="icon-btn" style={{ width: 18, height: 18 }} onClick={() => { setSearchQ(""); refresh(); }} title="Clear search">
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="mem-empty-state">
              <Brain size={40} />
              <p>
                {searchQ
                  ? `No memories matched "${searchQ}".`
                  : notes.length === 0
                    ? "No memories yet. Add context below, or run a mission — memories are auto-extracted when it completes."
                    : "No memories match the current filters."}
              </p>
            </div>
          ) : (
            <div className="mem-notes-grid">
              {filtered.map((n) => (
                <MemoryCard
                  key={n.id}
                  note={n}
                  agentName={agentName}
                  agentEmoji={agentEmoji}
                  onDelete={remove}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MemoryCard({
  note,
  agentName,
  agentEmoji,
  onDelete,
}: {
  note: MemoryNote;
  agentName: (id: string) => string;
  agentEmoji: (id: string) => string;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="mem-note-card">
      <div className="mem-note-head">
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <TierBadge tier={note.tier} />
          <span className="mem-scope-badge">
            {note.scope === "global"
              ? "🌐 Global"
              : `${agentEmoji(note.scope)} ${agentName(note.scope)}`}
          </span>
          {note.autoGenerated && (
            <span title={`Auto-extracted from mission${note.missionId ? ` ${note.missionId}` : ""}`}
              style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: "var(--accent)", background: "var(--accent-dim, color-mix(in srgb, var(--accent) 12%, transparent))", border: "1px solid color-mix(in srgb, var(--accent) 30%, transparent)", borderRadius: 4, padding: "1px 6px" }}>
              <Sparkles size={9} /> auto
            </span>
          )}
        </div>
        <button className="icon-btn sm" onClick={() => onDelete(note.id)} title="Delete memory">
          <Trash2 size={13} />
        </button>
      </div>
      <div className="mem-note-title">{note.title}</div>
      <div className="mem-note-content">{note.content}</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8, gap: 8 }}>
        <ImportanceBar importance={note.importance} />
        {note.tags && note.tags.length > 0 && (
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {note.tags.map((tag) => (
              <span key={tag} style={{ fontSize: 10, color: "var(--paper-faint)", background: "var(--ink-700)", borderRadius: 3, padding: "1px 5px" }}>
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
      {note.autoGenerated && note.missionId && (
        <div style={{ marginTop: 6, fontSize: 10, color: "var(--paper-faint)", display: "flex", alignItems: "center", gap: 4 }}>
          <ExternalLink size={9} />
          Mission: <code style={{ fontSize: 10 }}>{note.missionId.slice(0, 8)}…</code>
        </div>
      )}
    </div>
  );
}

// ── Knowledge Graph view ─────────────────────────────────────────────────────

const ENTITY_COLORS: Record<EntityType, string> = {
  person:      "#818cf8",
  company:     "#f472b6",
  technology:  "#34d399",
  concept:     "#fb923c",
  product:     "#60a5fa",
  methodology: "#fbbf24",
  other:       "#94a3b8",
};

function KnowledgeGraphView() {
  const [nodes, setNodes] = useState<KnowledgeNode[]>([]);
  const [edges, setEdges] = useState<KnowledgeEdge[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<KnowledgeNode | null>(null);
  const [clearing, setClearing] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.graph().then(({ nodes: n, edges: e }) => { setNodes(n); setEdges(e); }).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const deleteNode = useCallback(async (id: string) => {
    await api.deleteGraphNode(id);
    if (selected?.id === id) setSelected(null);
    load();
  }, [selected, load]);

  const clearAll = useCallback(async () => {
    if (!confirm("Clear the entire knowledge graph? This cannot be undone.")) return;
    setClearing(true);
    await api.clearGraph().finally(() => setClearing(false));
    setSelected(null);
    load();
  }, [load]);

  const filtered = search.trim()
    ? nodes.filter((n) =>
        n.label.toLowerCase().includes(search.toLowerCase()) ||
        n.description.toLowerCase().includes(search.toLowerCase()) ||
        n.type.includes(search.toLowerCase()))
    : nodes;

  // Find edges for a given node (both directions).
  const edgesFor = (nodeId: string) => edges.filter((e) => e.fromId === nodeId || e.toId === nodeId);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const typeGroups = filtered.reduce<Record<string, KnowledgeNode[]>>((acc, n) => {
    (acc[n.type] ??= []).push(n);
    return acc;
  }, {});

  return (
    <div className="page page-scroll">
      <header className="page-head">
        <h2><Network size={18} /> Knowledge Graph</h2>
        <p>
          {nodes.length} {nodes.length === 1 ? "entity" : "entities"} · {edges.length} {edges.length === 1 ? "relation" : "relations"}.
          {" "}Extracted from mission artifacts when GraphRAG is enabled in Settings → Memory.
        </p>
      </header>

      {nodes.length === 0 && !loading ? (
        <div className="mem-empty-state">
          <Network size={40} />
          <p>No entities yet. Enable <strong>GraphRAG</strong> in Settings → Memory and run a mission — entities will be extracted from deliverables automatically.</p>
        </div>
      ) : (
        <div className="graph-layout">
          {/* Left: entity list */}
          <div className="graph-sidebar">
            <div style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center" }}>
              <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 8, padding: "6px 10px" }}>
                <Search size={13} style={{ color: "var(--paper-faint)", flexShrink: 0 }} />
                <input
                  className="text-in"
                  style={{ background: "none", border: "none", padding: 0, flex: 1, fontSize: 12 }}
                  placeholder="Search entities…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && <button className="icon-btn" style={{ width: 16, height: 16 }} onClick={() => setSearch("")} title="Clear search"><X size={10} /></button>}
              </div>
              {nodes.length > 0 && (
                <button className="btn btn-ghost sm danger-btn" onClick={clearAll} disabled={clearing} title="Clear all entities and relations">
                  {clearing ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
                </button>
              )}
            </div>

            {loading && <div style={{ color: "var(--paper-faint)", fontSize: 12, padding: 8 }}><Loader2 size={12} className="spin" style={{ display: "inline", marginRight: 6 }} />Loading…</div>}

            {Object.entries(typeGroups).map(([type, typeNodes]) => (
              <div key={type} style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: ENTITY_COLORS[type as EntityType] ?? "var(--paper-faint)", marginBottom: 6 }}>
                  {type} · {typeNodes.length}
                </div>
                {typeNodes.map((n) => (
                  <button
                    key={n.id}
                    className={`graph-node-row${selected?.id === n.id ? " active" : ""}`}
                    onClick={() => setSelected(n)}
                  >
                    <span className="graph-node-dot" style={{ background: ENTITY_COLORS[n.type] ?? "var(--paper-faint)" }} />
                    <span className="graph-node-label">{n.label}</span>
                    <span className="graph-node-count">{edgesFor(n.id).length}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>

          {/* Right: detail panel */}
          <div className="graph-detail">
            {selected ? (
              <div className="graph-detail-card">
                <div className="graph-detail-head">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: ENTITY_COLORS[selected.type], background: `${ENTITY_COLORS[selected.type]}1a`, border: `1px solid ${ENTITY_COLORS[selected.type]}44`, borderRadius: 4, padding: "1px 6px" }}>{selected.type}</span>
                    </div>
                    <h3 style={{ fontSize: 18, fontWeight: 700, color: "var(--paper)", margin: 0 }}>{selected.label}</h3>
                  </div>
                  <button className="icon-btn sm" title="Delete entity" onClick={() => deleteNode(selected.id)}>
                    <Trash2 size={13} />
                  </button>
                </div>
                <p style={{ fontSize: 13, color: "var(--paper-dim)", margin: "8px 0 16px" }}>{selected.description}</p>

                {/* Relations */}
                {edgesFor(selected.id).length > 0 && (
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "var(--paper-faint)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>Relations</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {edgesFor(selected.id).map((e) => {
                        const isFrom = e.fromId === selected.id;
                        const otherId = isFrom ? e.toId : e.fromId;
                        const other = nodeById.get(otherId);
                        return (
                          <div key={e.id} className="graph-edge-row" onClick={() => other && setSelected(other)}>
                            <span className="graph-edge-dir">{isFrom ? "→" : "←"}</span>
                            <span className="graph-edge-rel">{e.relation}</span>
                            {other && (
                              <>
                                <span className="graph-node-dot" style={{ background: ENTITY_COLORS[other.type], flexShrink: 0 }} />
                                <span className="graph-edge-target">{other.label}</span>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selected.missionIds.length > 0 && (
                  <div style={{ marginTop: 16, fontSize: 10, color: "var(--paper-faint)" }}>
                    <div style={{ fontWeight: 600, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>Source missions</div>
                    {selected.missionIds.map((id) => (
                      <code key={id} style={{ display: "block", fontSize: 10 }}>{id.slice(0, 12)}…</code>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 12, color: "var(--paper-faint)" }}>
                <Network size={36} style={{ opacity: 0.3 }} />
                <p style={{ fontSize: 13 }}>Select an entity to inspect its relationships.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
