import { useEffect, useRef, useState } from "react";
import { Puzzle, Check, Plus, Upload, X, Trash2, Loader2, Link, ShoppingBag, Star, Download, BookOpen, ExternalLink, AlertTriangle, Globe, Users, MessageCircle, ArrowLeft, Send } from "lucide-react";
import type { Skill, SkillComment } from "@founder/shared";
import { api } from "../api";
import { Markdown } from "../markdown";

type SkillTab = "library" | "marketplace";

// Browse, install, CREATE, UPLOAD, and delete skills. Installed skills are injected into every
// agent's system prompt. Uploaded skills are markdown files (optional YAML frontmatter) — same
// shape as the agency-agents persona files, so the founder can hand-craft skills offline.

type MktSkill = Skill & {
  author?: string;
  stars?: number;
  starredByMe?: boolean;
  commentCount?: number;
};

function skillSummary(skill: Skill): string {
  if (skill.description.trim()) return skill.description.trim();
  if (/^\s*(?:<!doctype html|<html|<head)/i.test(skill.instructions)) {
    return "This legacy import contains webpage HTML. Re-import it from the original URL to restore the skill instructions.";
  }
  const paragraph = skill.instructions
    .replace(/^---[\s\S]*?---\s*/m, "")
    .split(/\n\s*\n/)
    .map((part) => part.replace(/^#{1,6}\s+/gm, "").replace(/[*_`>#]/g, "").replace(/\s+/g, " ").trim())
    .find(Boolean) ?? "Open the skill details to review how it works.";
  return paragraph.length > 220 ? `${paragraph.slice(0, 217).trimEnd()}...` : paragraph;
}

export function SkillsView() {
  const [skillTab, setSkillTab] = useState<SkillTab>("library");
  const [skills, setSkills] = useState<Skill[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("All");
  const [composer, setComposer] = useState<"create" | null>(null);
  const [urlMode, setUrlMode] = useState(false);
  const [urlValue, setUrlValue] = useState("");
  const [urlBusy, setUrlBusy] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [mktSkills, setMktSkills] = useState<MktSkill[]>([]);
  const [mktBusy, setMktBusy] = useState<string | null>(null);
  const [mktFilter, setMktFilter] = useState("All");
  const [selectedSkill, setSelectedSkill] = useState<Skill | null>(null);
  const [shareTarget, setShareTarget] = useState<Skill | null>(null);
  const [commentsSkill, setCommentsSkill] = useState<MktSkill | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  const refresh = () => api.skills().then(setSkills).catch(() => {});
  const refreshMarket = () => api.marketplaceSkills().then(setMktSkills).catch(() => {});
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    if (skillTab === "marketplace") refreshMarket();
  }, [skillTab]);

  const toggle = async (s: Skill) => {
    setBusy(s.id);
    try { setSkills(await api.installSkill(s.id, !s.installed)); }
    finally { setBusy(null); }
  };

  const remove = async (s: Skill) => {
    if (!confirm(`Remove "${s.name}" from My Skills? Its Marketplace listing will not be affected.`)) return;
    setBusy(s.id);
    try {
      await api.deleteSkill(s.id);
      await refresh();
    }
    catch (e) { alert((e as Error).message); }
    finally { setBusy(null); }
  };

  const openUrlMode = () => { setUrlMode(true); setUrlValue(""); setUrlError(null); setTimeout(() => urlRef.current?.focus(), 50); };

  const importFromUrl = async () => {
    const url = urlValue.trim();
    if (!url) return;
    setUrlBusy(true);
    setUrlError(null);
    try {
      await api.importSkillFromUrl(url);
      setUrlMode(false);
      setUrlValue("");
      await refresh();
    } catch (e) {
      setUrlError((e as Error).message);
    } finally {
      setUrlBusy(false);
    }
  };

  const onPickFile = () => fileRef.current?.click();
  const onFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const content = await file.text();
      await api.uploadSkill(file.name, content);
      await refresh();
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const importFromMarket = async (id: string) => {
    setMktBusy(id);
    try {
      await api.importMarketplaceSkill(id);
      await refresh();
      setMktSkills(prev => prev.map(s => s.id === id ? { ...s, installed: false } : s));
      await api.marketplaceSkills().then(setMktSkills).catch(() => {});
    } catch (e) { alert((e as Error).message); }
    finally { setMktBusy(null); }
  };

  const installFromMarket = async (id: string) => {
    const s = skills.find(x => x.id === id);
    if (s) { await api.installSkill(id, !s.installed).then(setSkills).catch(() => {}); return; }
    await importFromMarket(id);
  };

  const handleStar = async (skill: MktSkill) => {
    // Optimistic update
    setMktSkills(prev => prev.map(s => s.id === skill.id
      ? { ...s, starredByMe: !s.starredByMe, stars: (s.stars ?? 0) + (s.starredByMe ? -1 : 1) }
      : s
    ));
    try {
      const { count } = await api.starSkill(skill.id);
      setMktSkills(prev => prev.map(s => s.id === skill.id ? { ...s, stars: count } : s));
    } catch {
      refreshMarket(); // revert on error
    }
  };

  const cats = ["All", ...[...new Set(skills.map((s) => s.category))].sort()];
  const installed = skills.filter((s) => s.installed).length;
  const shown = filter === "All" ? skills : skills.filter((s) => s.category === filter);
  const mktCats = ["All", ...[...new Set(mktSkills.map(s => s.category))].sort()];
  const mktShown = mktFilter === "All" ? mktSkills : mktSkills.filter(s => s.category === mktFilter);
  const installedMktIds = new Set(skills.map(s => s.id));

  return (
    <div className="page page-scroll">
      <header className="page-head">
        <div className="page-head-row">
          <div>
            <h2><Puzzle size={18} /> Skills</h2>
            <p>{installed} of {skills.length} installed. Installed skills are injected into every agent's prompt.</p>
          </div>
          <div className="page-actions">
            {skillTab === "library" && (<>
              <button className="btn btn-ghost sm" onClick={openUrlMode}>
                <Link size={14} /> From URL
              </button>
              <button className="btn btn-ghost sm" onClick={onPickFile}>
                <Upload size={14} /> Upload
              </button>
              <button className="btn btn-primary sm" onClick={() => setComposer("create")}>
                <Plus size={14} /> New skill
              </button>
              <input ref={fileRef} type="file" accept=".md,.markdown,.txt" style={{ display: "none" }} onChange={onFileChosen} />
            </>)}
          </div>
        </div>
      </header>

      {/* Tab bar */}
      <div className="subtabs" style={{ marginBottom: 0 }}>
        <button className={`subtab${skillTab === "library" ? " active" : ""}`} onClick={() => setSkillTab("library")}>
          <Puzzle size={13} /> My Skills ({skills.length})
        </button>
        <button className={`subtab${skillTab === "marketplace" ? " active" : ""}`} onClick={() => setSkillTab("marketplace")}>
          <ShoppingBag size={13} /> Marketplace ({mktSkills.length})
        </button>
      </div>

      {skillTab === "marketplace" && (
        <>
          <div className="skill-filters">
            {mktCats.map(c => (
              <button key={c} className={`chip-btn ${mktFilter === c ? "on" : ""}`} onClick={() => setMktFilter(c)}>{c}</button>
            ))}
          </div>
          <div className="skill-grid-all">
            {mktShown.map(s => {
              const alreadyIn = installedMktIds.has(s.id);
              const isInstalled = skills.find(x => x.id === s.id)?.installed;
              const isCommunity = s.isCommunity;
              const sharedDate = s.sharedAt
                ? new Date(s.sharedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
                : null;
              return (
                <div key={s.id} className={`skill-card${isInstalled ? " on" : ""}${isCommunity ? " skill-card-community" : ""}`}>
                  <div className="skill-top">
                    <div className="skill-name">
                      {s.name}
                      {isCommunity && (
                        <span style={{
                          fontSize: 9, fontWeight: 700, letterSpacing: "0.05em", padding: "1px 6px",
                          borderRadius: 20, background: "color-mix(in srgb, var(--accent) 15%, transparent)",
                          border: "1px solid color-mix(in srgb, var(--accent) 30%, transparent)",
                          color: "var(--accent)", textTransform: "uppercase", flexShrink: 0,
                        }}>
                          community
                        </span>
                      )}
                    </div>
                    <button
                      className={`pill-btn${isInstalled ? " installed" : ""}`}
                      disabled={mktBusy === s.id}
                      onClick={() => installFromMarket(s.id)}
                    >
                      {mktBusy === s.id
                        ? <Loader2 size={12} className="spin" />
                        : isInstalled ? <><Check size={12} /> Installed</>
                        : alreadyIn ? <><Check size={12} /> Add to library</>
                        : <><Download size={12} /> Import</>}
                    </button>
                  </div>
                  <span className="skill-cat-chip">{s.category}</span>
                  {/* Community uploader info */}
                  {isCommunity && s.sharedBy && (
                    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--paper-faint)", marginBottom: 4 }}>
                      <Users size={11} />
                      <span>by <strong style={{ color: "var(--paper-dim)" }}>{s.sharedBy}</strong>
                        {sharedDate && <span style={{ color: "var(--paper-faint)" }}> · {sharedDate}</span>}
                      </span>
                    </div>
                  )}
                  <p className="skill-desc">{skillSummary(s)}</p>
                  <div className="tag-row">{s.tags.map(t => <span key={t} className="tag">#{t}</span>)}</div>
                  <div className="skill-card-footer">
                    <button className="skill-details-btn" type="button" onClick={() => setSelectedSkill(s)} title="How it works">
                      <BookOpen size={12} /> How it works
                    </button>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {/* Star button */}
                      <button
                        onClick={() => handleStar(s)}
                        title={s.starredByMe ? "Remove star" : "Star this skill"}
                        style={{
                          display: "flex", alignItems: "center", gap: 4,
                          background: "none", border: "none", cursor: "pointer", padding: "2px 5px",
                          borderRadius: 6, fontSize: 11, fontWeight: 600,
                          color: s.starredByMe ? "var(--gold)" : "var(--paper-faint)",
                          transition: "color 0.15s",
                        }}
                      >
                        <Star size={12} fill={s.starredByMe ? "currentColor" : "none"} strokeWidth={s.starredByMe ? 0 : 1.5} />
                        {s.stars ?? 0}
                      </button>
                      {/* Comment button */}
                      <button
                        onClick={() => setCommentsSkill(s)}
                        title="View comments"
                        style={{
                          display: "flex", alignItems: "center", gap: 4,
                          background: "none", border: "none", cursor: "pointer", padding: "2px 5px",
                          borderRadius: 6, fontSize: 11, fontWeight: 600,
                          color: "var(--paper-faint)", transition: "color 0.15s",
                        }}
                      >
                        <MessageCircle size={12} />
                        {s.commentCount ?? 0}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {skillTab === "library" && urlMode && (
        <div className="skill-url-bar">
          <Link size={14} className="skill-url-icon" />
          <input
            ref={urlRef}
            className="text-in skill-url-input"
            placeholder="https://example.com/my-skill.md"
            value={urlValue}
            onChange={(e) => { setUrlValue(e.target.value); setUrlError(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") importFromUrl(); if (e.key === "Escape") setUrlMode(false); }}
            disabled={urlBusy}
          />
          <button className="btn btn-primary sm" onClick={importFromUrl} disabled={urlBusy || !urlValue.trim()}>
            {urlBusy ? <Loader2 size={13} className="spin" /> : "Import"}
          </button>
          <button className="icon-btn sm" onClick={() => setUrlMode(false)} disabled={urlBusy} title="Cancel">
            <X size={14} />
          </button>
          {urlError && <span className="skill-url-err">{urlError}</span>}
        </div>
      )}

      {skillTab === "library" && <><div className="skill-filters">
        {cats.map((c) => (
          <button key={c} className={`chip-btn ${filter === c ? "on" : ""}`} onClick={() => setFilter(c)}>{c}</button>
        ))}
      </div>

      <div className="skill-grid-all">
        {shown.map((s) => {
          const isShared = Boolean(s.sharedBy && s.sharedAt);
          return (
            <div className={`skill-card ${s.installed ? "on" : ""}`} key={s.id}>
              <div className="skill-top">
                <div className="skill-name">
                  {s.name}
                  {s.custom && <span className="custom-badge">custom</span>}
                  {isShared && (
                    <span style={{
                      fontSize: 9, fontWeight: 700, letterSpacing: "0.05em", padding: "1px 6px",
                      borderRadius: 20, background: "color-mix(in srgb, var(--gold) 14%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--gold) 30%, transparent)",
                      color: "var(--gold)", textTransform: "uppercase",
                    }}>
                      shared
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {/* Share / Unshare button */}
                  <button
                    className="icon-btn sm"
                    disabled={busy === s.id}
                    onClick={() => isShared
                      ? (confirm(`Remove "${s.name}" from the community Marketplace?`) && api.unshareSkill(s.id).then(() => { refresh(); refreshMarket(); }))
                      : setShareTarget(s)
                    }
                    title={isShared ? "Remove from Marketplace" : "Share to Marketplace"}
                    style={{ color: isShared ? "var(--gold)" : undefined }}
                  >
                    <Globe size={13} />
                  </button>
                  <button
                    className="icon-btn sm skill-delete-btn"
                    disabled={busy === s.id}
                    onClick={() => remove(s)}
                    title="Remove from My Skills"
                    aria-label={`Remove ${s.name} from My Skills`}
                  >
                    <Trash2 size={13} />
                  </button>
                  <button className={`pill-btn ${s.installed ? "installed" : ""}`} disabled={busy === s.id} onClick={() => toggle(s)}>
                    {s.installed ? <><Check size={13} /> Installed</> : <><Plus size={13} /> Install</>}
                  </button>
                </div>
              </div>
              <span className="skill-cat-chip">{s.category}</span>
              <p className="skill-desc">{skillSummary(s)}</p>
              {s.tags?.length > 0 && (
                <div className="tag-row">
                  {s.tags.map((t) => <span key={t} className="tag">#{t}</span>)}
                </div>
              )}
              <div className="skill-card-footer">
                <button className="skill-details-btn" type="button" onClick={() => setSelectedSkill(s)}><BookOpen size={12} /> How it works</button>
                <span>{s.instructions.length.toLocaleString()} chars</span>
              </div>
            </div>
          );
        })}
      </div>

      </>}

      {composer === "create" && <ComposeModal onClose={() => setComposer(null)} onSaved={() => { setComposer(null); refresh(); }} />}
      {selectedSkill && <SkillDetailsModal skill={selectedSkill} onClose={() => setSelectedSkill(null)} />}
      {shareTarget && (
        <ShareModal
          skill={shareTarget}
          onClose={() => setShareTarget(null)}
          onShared={() => { setShareTarget(null); refresh(); refreshMarket(); }}
        />
      )}
      {commentsSkill && (
        <SkillCommentsModal
          skill={commentsSkill}
          onClose={() => setCommentsSkill(null)}
          onCommentAdded={() => {
            setMktSkills(prev => prev.map(s =>
              s.id === commentsSkill.id ? { ...s, commentCount: (s.commentCount ?? 0) + 1 } : s
            ));
          }}
        />
      )}
    </div>
  );
}

function SkillDetailsModal({ skill, onClose }: { skill: Skill; onClose: () => void }) {
  const htmlImport = /^\s*(?:<!doctype html|<html|<head)/i.test(skill.instructions);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="overlay" onClick={onClose}>
      <section className="skill-detail-modal" role="dialog" aria-modal="true" aria-labelledby="skill-detail-title" onClick={(event) => event.stopPropagation()}>
        <header className="skill-detail-head">
          <div>
            <div className="skill-detail-eyebrow"><span>{skill.category}</span>{skill.custom && <span>custom</span>}{skill.installed && <span className="installed">installed</span>}</div>
            <h2 id="skill-detail-title">{skill.name}</h2>
            <p>{skillSummary(skill)}</p>
          </div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close" title="Close"><X size={16} /></button>
        </header>

        <div className="skill-detail-meta">
          {skill.tags?.length > 0 && <div className="tag-row">{skill.tags.map((tag) => <span className="tag" key={tag}>#{tag}</span>)}</div>}
          {skill.sourceUrl && <a href={skill.sourceUrl} target="_blank" rel="noreferrer">Original source <ExternalLink size={11} /></a>}
        </div>

        <div className="skill-detail-label"><BookOpen size={12} /> How this skill works</div>
        <div className="skill-detail-content">
          {htmlImport ? (
            <div className="skill-import-warning"><AlertTriangle size={18} /><div><strong>Webpage HTML was saved by the old importer.</strong><p>Delete or re-import this skill from its original URL. The updated importer will retrieve the real SKILL.md file instead.</p></div></div>
          ) : <Markdown text={skill.instructions} />}
        </div>
      </section>
    </div>
  );
}

function ComposeModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Custom");
  const [tags, setTags] = useState("");
  const [instructions, setInstructions] = useState("");
  const [installed, setInstalled] = useState(true);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await api.createSkill({
        name,
        description,
        category,
        tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
        instructions,
        installed,
      });
      onSaved();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="roster" style={{ width: "min(620px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="roster-head">
          <h3>New skill</h3>
          <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>
        <div className="roster-body">
          <label className="field">
            <span>Name</span>
            <input className="text-in" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mobile-first" />
          </label>
          <div className="mem-row" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <label className="field">
              <span>Category</span>
              <input className="text-in" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Design / Engineering / Marketing …" />
            </label>
            <label className="field">
              <span>Tags (comma-separated)</span>
              <input className="text-in" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="mobile, responsive, ui" />
            </label>
          </div>
          <label className="field">
            <span>Description (short)</span>
            <input className="text-in" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One-line description for the card." />
          </label>
          <label className="field">
            <span>Instructions — what every agent should do when this skill is installed</span>
            <textarea
              className="text-in area"
              rows={6}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g. Design every UI mobile-first. Touch targets ≥ 44px. Validate every screen at 360px width before larger sizes."
            />
          </label>
          <label className="check-row">
            <input type="checkbox" checked={installed} onChange={(e) => setInstalled(e.target.checked)} />
            <span>Install immediately</span>
          </label>
          <div style={{ textAlign: "right", marginTop: 14 }}>
            <button className="btn btn-primary" disabled={busy || !name.trim() || !instructions.trim()} onClick={save}>
              {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />} Create skill
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ShareModal({ skill, onClose, onShared }: {
  skill: Skill;
  onClose: () => void;
  onShared: () => void;
}) {
  const [authorName, setAuthorName] = useState("");
  const [busy, setBusy] = useState(false);

  const share = async () => {
    setBusy(true);
    try {
      await api.shareSkill(skill.id, authorName.trim() || undefined);
      onShared();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="roster" style={{ width: "min(500px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="roster-head">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Globe size={16} /> Share to Marketplace
          </h3>
          <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>
        <div className="roster-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>

          {/* Skill preview */}
          <div style={{
            background: "var(--ink-700)", border: "1px solid var(--line-soft)",
            borderRadius: 10, padding: "12px 14px",
          }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--paper)", marginBottom: 6 }}>{skill.name}</div>
            <span style={{
              fontSize: 10, fontWeight: 700, letterSpacing: "0.04em", padding: "2px 7px",
              borderRadius: 20, background: "var(--ink-600)", border: "1px solid var(--line-soft)",
              color: "var(--paper-faint)", textTransform: "uppercase",
            }}>
              {skill.category}
            </span>
            <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--paper-faint)", lineHeight: 1.5 }}>
              {skillSummary(skill)}
            </p>
            {skill.tags?.length > 0 && (
              <div className="tag-row" style={{ marginTop: 8 }}>
                {skill.tags.map(t => <span key={t} className="tag">#{t}</span>)}
              </div>
            )}
          </div>

          <p style={{ margin: 0, fontSize: 12.5, color: "var(--paper-dim)", lineHeight: 1.6 }}>
            Publishing adds this skill to the <strong>Marketplace</strong> tab where anyone using this workspace can discover,
            import, and install it. Your name will appear on the card.
          </p>

          <label className="field" style={{ margin: 0 }}>
            <span>Your name <span style={{ fontWeight: 400, color: "var(--paper-faint)" }}>(shown on the Marketplace card)</span></span>
            <input
              className="text-in"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="e.g. Ram Phoogat"
              autoFocus
              onKeyDown={(e) => { if (e.key === "Enter") share(); if (e.key === "Escape") onClose(); }}
            />
          </label>

          <div style={{
            display: "flex", alignItems: "center", gap: 8, padding: "9px 12px",
            background: "color-mix(in srgb, var(--accent) 8%, transparent)",
            border: "1px solid color-mix(in srgb, var(--accent) 25%, transparent)",
            borderRadius: 8, fontSize: 11.5, color: "var(--paper-dim)", lineHeight: 1.5,
          }}>
            <Users size={13} style={{ color: "var(--accent)", flexShrink: 0 }} />
            The Marketplace is the community hub — the one place where all users can discover and share skills with each other.
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="btn btn-ghost sm" onClick={onClose} disabled={busy}>Cancel</button>
            <button
              className="btn btn-primary sm"
              onClick={share}
              disabled={busy}
              style={{ display: "flex", alignItems: "center", gap: 6 }}
            >
              {busy ? <Loader2 size={13} className="spin" /> : <><Globe size={13} /> Publish to Marketplace</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- Skill Comments Page (full-screen side panel) ----------------------------

function SkillCommentsModal({
  skill,
  onClose,
  onCommentAdded,
}: {
  skill: MktSkill;
  onClose: () => void;
  onCommentAdded: () => void;
}) {
  const [comments, setComments] = useState<SkillComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [author, setAuthor] = useState("");
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.listSkillComments(skill.id)
      .then(setComments)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [skill.id]);

  useEffect(() => {
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const postComment = async () => {
    const t = text.trim();
    if (!t) return;
    setPosting(true);
    try {
      const c = await api.addSkillComment(skill.id, author.trim() || "Anonymous", t);
      setComments(prev => [...prev, c]);
      setText("");
      onCommentAdded();
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setPosting(false);
    }
  };

  const isCommunity = skill.isCommunity;
  const sharedDate = skill.sharedAt
    ? new Date(skill.sharedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : null;

  return (
    <div className="overlay skill-comments-overlay" onClick={onClose}>
      <div
        className="skill-comments-panel"
        style={{
          background: "var(--ink-900)", borderLeft: "1px solid var(--line-soft)",
          boxShadow: "-8px 0 40px rgba(0,0,0,0.5)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ─────────────────────────────────────────── */}
        <div style={{
          display: "flex", alignItems: "center", gap: 12, padding: "16px 20px",
          borderBottom: "1px solid var(--line-soft)", flexShrink: 0,
        }}>
          <button
            className="btn btn-ghost sm"
            onClick={onClose}
            title="Back to Marketplace"
            style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--paper)" }}>{skill.name}</span>
              {isCommunity && (
                <span style={{
                  fontSize: 9, fontWeight: 700, letterSpacing: "0.05em", padding: "1px 6px", borderRadius: 20,
                  background: "color-mix(in srgb, var(--accent) 15%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--accent) 30%, transparent)",
                  color: "var(--accent)", textTransform: "uppercase",
                }}>community</span>
              )}
            </div>
            <div style={{ fontSize: 11, color: "var(--paper-faint)", marginTop: 2 }}>
              {skill.category}
              {isCommunity && skill.sharedBy && (
                <> · by <strong style={{ color: "var(--paper-dim)" }}>{skill.sharedBy}</strong>
                  {sharedDate && <> · {sharedDate}</>}
                </>
              )}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>

        {/* ── Skill info card ─────────────────────────────────── */}
        <div style={{
          margin: "14px 20px 0", padding: "12px 14px",
          background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 10, flexShrink: 0,
        }}>
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--paper-dim)", lineHeight: 1.65 }}>
            {skillSummary(skill)}
          </p>
          {skill.tags?.length > 0 && (
            <div className="tag-row" style={{ marginTop: 8 }}>
              {skill.tags.map(t => <span key={t} className="tag">#{t}</span>)}
            </div>
          )}
          <div style={{ display: "flex", gap: 12, marginTop: 10, fontSize: 11, color: "var(--paper-faint)" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 4, color: skill.starredByMe ? "var(--gold)" : undefined }}>
              <Star size={11} fill={skill.starredByMe ? "currentColor" : "none"} /> {skill.stars ?? 0} stars
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <MessageCircle size={11} /> {comments.length} comments
            </span>
          </div>
        </div>

        {/* ── Comments list ───────────────────────────────────── */}
        <div className="skill-comments-list">
          <div style={{
            fontSize: 11, fontWeight: 700, color: "var(--paper-faint)", textTransform: "uppercase",
            letterSpacing: "0.07em", marginBottom: 16, display: "flex", alignItems: "center", gap: 6,
          }}>
            <MessageCircle size={12} />
            {loading ? "Loading comments…" : comments.length === 0 ? "No comments yet" : `${comments.length} comment${comments.length !== 1 ? "s" : ""}`}
          </div>

          {loading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "32px 0" }}>
              <Loader2 className="spin" size={18} />
            </div>
          ) : comments.length === 0 ? (
            <div style={{
              textAlign: "center", padding: "48px 0", color: "var(--paper-faint)", fontSize: 13, lineHeight: 1.7,
            }}>
              <MessageCircle size={28} style={{ display: "block", margin: "0 auto 12px", opacity: 0.25 }} />
              No comments yet — be the first to share your thoughts.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {comments.map((c) => (
                <div key={c.id} style={{
                  background: "var(--ink-800)", border: "1px solid var(--line-soft)",
                  borderRadius: 10, padding: "12px 14px",
                }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                      <div style={{
                        width: 30, height: 30, borderRadius: "50%", flexShrink: 0,
                        background: "var(--ink-700)", border: "1px solid var(--line-soft)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 13, fontWeight: 700, color: "var(--accent)",
                      }}>
                        {c.author.charAt(0).toUpperCase()}
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--paper)" }}>{c.author}</span>
                    </div>
                    <span style={{ fontSize: 10, color: "var(--paper-faint)" }}>
                      {new Date(c.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                      {" · "}
                      {new Date(c.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--paper-dim)", lineHeight: 1.7, whiteSpace: "pre-wrap" }}>
                    {c.text}
                  </p>
                </div>
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* ── Add comment form ─────────────────────────────────── */}
        <div className="skill-comments-form">
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--paper-dim)", marginBottom: 10 }}>
            Leave a comment
          </div>
          <label className="field skill-comments-author" style={{ margin: "0 0 10px" }}>
            <span>Your name <span style={{ color: "var(--paper-faint)", fontWeight: 400 }}>(optional)</span></span>
            <input
              className="text-in"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Anonymous"
            />
          </label>
          <div className="skill-comments-compose">
            <textarea
              className="text-in skill-comments-textarea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Share your experience with this skill…"
              rows={3}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) postComment(); }}
            />
            <button
              className="btn btn-primary sm skill-comments-submit"
              onClick={postComment}
              disabled={posting || !text.trim()}
              title="Post comment (Ctrl+Enter)"
            >
              {posting ? <Loader2 size={13} className="spin" /> : <><Send size={13} /> Post</>}
            </button>
          </div>
          <div style={{ fontSize: 10, color: "var(--paper-faint)", marginTop: 7 }}>
            Ctrl+Enter to post · Visible to everyone in this workspace
          </div>
        </div>
      </div>
    </div>
  );
}
