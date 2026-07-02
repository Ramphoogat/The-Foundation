import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Eye, Edit3, Loader2, Wand2 } from "lucide-react";
import { streamChat } from "../streamChat";
import { Markdown } from "../markdown";

interface Doc { id: string; title: string; content: string; updatedAt: number; }

const LS_DOCS  = "founder.docs.list";
const LS_MODEL = "founder.docs.model";
const loadDocs  = (): Doc[] => { try { return JSON.parse(localStorage.getItem(LS_DOCS) ?? "[]"); } catch { return []; } };
const saveDocs  = (d: Doc[]) => localStorage.setItem(LS_DOCS, JSON.stringify(d));

const AI_ACTIONS = [
  { label: "Improve writing", prompt: (t: string) => `Improve the writing quality, clarity, and flow of this document. Return only the improved document, no commentary:\n\n${t}` },
  { label: "Expand", prompt: (t: string) => `Expand this document with more detail, examples, and depth. Return only the expanded document:\n\n${t}` },
  { label: "Summarize", prompt: (t: string) => `Summarize this document into a concise overview (3–5 sentences). Return only the summary:\n\n${t}` },
  { label: "Fix grammar", prompt: (t: string) => `Fix all grammar, spelling, and punctuation errors in this document. Return only the corrected document:\n\n${t}` },
  { label: "Convert to bullets", prompt: (t: string) => `Convert this document into a clean, well-organized bullet-point list. Return only the list:\n\n${t}` },
];

export function DocumentsView() {
  const [docs, setDocs]       = useState<Doc[]>(loadDocs);
  const [activeId, setActiveId] = useState<string | null>(() => loadDocs()[0]?.id ?? null);
  const [preview, setPreview] = useState(false);
  const [aiBusy, setAiBusy]   = useState(false);
  const [model, setModel]     = useState(() => localStorage.getItem(LS_MODEL) ?? "");
  const [models, setModels]   = useState<{ id: string; label: string }[]>([]);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const active = docs.find(d => d.id === activeId) ?? null;

  useEffect(() => {
    fetch("/api/settings/bundle").then(r => r.json()).then(b => {
      setModels(b.models ?? []);
      if (!localStorage.getItem(LS_MODEL)) setModel(b.settings?.defaultModel ?? "");
    }).catch(() => {});
  }, []);

  useEffect(() => { localStorage.setItem(LS_MODEL, model); }, [model]);

  const newDoc = () => {
    const d: Doc = { id: `${Date.now()}`, title: "Untitled", content: "", updatedAt: Date.now() };
    const next = [d, ...docs]; setDocs(next); saveDocs(next); setActiveId(d.id);
  };

  const del = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = docs.filter(d => d.id !== id); setDocs(next); saveDocs(next);
    if (activeId === id) setActiveId(next[0]?.id ?? null);
  };

  const patch = (id: string, fields: Partial<Doc>) => {
    const next = docs.map(d => d.id === id ? { ...d, ...fields, updatedAt: Date.now() } : d);
    setDocs(next); saveDocs(next);
  };

  const runAI = async (actionIdx: number) => {
    if (!active || !model || aiBusy) return;
    const { prompt } = AI_ACTIONS[actionIdx];
    setAiBusy(true);
    let result = "";
    await streamChat(
      model,
      "You are a professional writing assistant.",
      [{ role: "user", content: prompt(active.content) }],
      chunk => { result += chunk; patch(active.id, { content: result }); },
      () => setAiBusy(false),
      () => setAiBusy(false),
    );
  };

  return (
    <div style={{ display: "flex", height: "100%", overflow: "hidden" }}>
      {/* Sidebar */}
      <aside style={{ width: 220, flexShrink: 0, display: "flex", flexDirection: "column", borderRight: "1px solid var(--line-soft)", background: "var(--ink-850)" }}>
        <div style={{ padding: "12px 10px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--line-soft)" }}>
          <span className="shead" style={{ padding: 0 }}>Documents</span>
          <button className="icon-btn" onClick={newDoc} title="New document" style={{ width: 24, height: 24 }}><Plus size={13} /></button>
        </div>
        <div style={{ flex: 1, overflowY: "auto" }}>
          {docs.length === 0 && <p style={{ padding: "14px 12px", fontSize: 12, color: "var(--paper-faint)" }}>No documents yet.</p>}
          {docs.map(d => (
            <div key={d.id} className={`chat-convo-row${d.id === activeId ? " active" : ""}`} onClick={() => setActiveId(d.id)}>
              <span className="chat-convo-title">{d.title || "Untitled"}</span>
              <button className="chat-convo-del" onClick={e => del(d.id, e)}><Trash2 size={11} /></button>
            </div>
          ))}
        </div>
      </aside>

      {/* Editor */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, overflow: "hidden" }}>
        {!active ? (
          <div className="view-empty" style={{ marginTop: 80 }}>
            <div className="glyph">📄</div>
            <h2>No document open</h2>
            <p>Create a new document or select one from the sidebar.</p>
            <button className="btn btn-primary" onClick={newDoc}><Plus size={13} /> New document</button>
          </div>
        ) : (
          <>
            {/* Toolbar */}
            <div style={{ padding: "10px 20px", borderBottom: "1px solid var(--line-soft)", display: "flex", gap: 8, alignItems: "center", background: "var(--ink-900)", flexWrap: "wrap" }}>
              <input className="text-in" value={active.title} onChange={e => patch(active.id, { title: e.target.value })}
                style={{ fontWeight: 600, fontSize: 15, border: "none", background: "transparent", flex: 1, minWidth: 120, padding: "0 4px" }}
                placeholder="Document title" />
              <button className={`btn btn-ghost sm${preview ? " active" : ""}`} onClick={() => setPreview(v => !v)}>
                {preview ? <><Edit3 size={12} /> Edit</> : <><Eye size={12} /> Preview</>}
              </button>
              <select className="select sm" value={model} onChange={e => setModel(e.target.value)} style={{ maxWidth: 200 }}>
                <option value="">— model for AI —</option>
                {models.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </div>

            {/* AI action bar */}
            <div style={{ padding: "6px 20px", borderBottom: "1px solid var(--line-soft)", display: "flex", gap: 6, alignItems: "center", background: "var(--ink-850)" }}>
              <Wand2 size={12} style={{ color: "var(--paper-faint)" }} />
              {AI_ACTIONS.map((a, i) => (
                <button key={i} className="btn btn-ghost sm" onClick={() => runAI(i)} disabled={aiBusy || !model || !active.content.trim()}>
                  {aiBusy ? <Loader2 size={11} className="spin" /> : a.label}
                </button>
              ))}
            </div>

            {/* Body */}
            <div style={{ flex: 1, overflow: "hidden", display: "flex" }}>
              {preview ? (
                <div style={{ flex: 1, overflowY: "auto", padding: "28px 40px" }}>
                  {active.content ? <div className="artifact-body"><Markdown text={active.content} /></div>
                    : <p style={{ color: "var(--paper-faint)", fontSize: 13 }}>Nothing to preview yet.</p>}
                </div>
              ) : (
                <textarea ref={textRef} className="text-in area" style={{ flex: 1, resize: "none", border: "none", borderRadius: 0, padding: "28px 40px", fontSize: 14, lineHeight: 1.7, fontFamily: "var(--font-body)", background: "var(--ink-900)" }}
                  value={active.content} placeholder="Start writing…"
                  onChange={e => patch(active.id, { content: e.target.value })} />
              )}
            </div>

            {/* Footer */}
            <div style={{ padding: "4px 20px 8px", fontSize: 11, color: "var(--paper-faint)", borderTop: "1px solid var(--line-soft)" }}>
              {active.content.split(/\s+/).filter(Boolean).length} words · {active.content.length} chars · saved locally
            </div>
          </>
        )}
      </div>
    </div>
  );
}
