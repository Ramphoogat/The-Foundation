import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Play, Loader2 } from "lucide-react";
import type { ModelInfo } from "@founder/shared";
import { api } from "../api";
import { streamChat } from "../streamChat";
import { Markdown } from "../markdown";

interface Panel {
  id: string;
  modelId: string;
  text: string;
  streaming: boolean;
  tokensOut: number;
  latencyMs: number;
  costUsd: number;
  error?: string;
}

const newPanel = (modelId = ""): Panel => ({ id: `${Date.now()}-${Math.random()}`, modelId, text: "", streaming: false, tokensOut: 0, latencyMs: 0, costUsd: 0 });

export function CompareView() {
  const [models, setModels]   = useState<ModelInfo[]>([]);
  const [prompt, setPrompt]   = useState("");
  const [system, setSystem]   = useState("You are a helpful AI assistant.");
  const [panels, setPanels]   = useState<Panel[]>([newPanel(), newPanel()]);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    api.settings().then(b => {
      setModels(b.models);
      if (b.models.length >= 2) {
        setPanels([newPanel(b.models[0].id), newPanel(b.models[1]?.id ?? b.models[0].id)]);
      }
    }).catch(() => {});
  }, []);

  const addPanel = () => setPanels(p => [...p, newPanel(models[0]?.id ?? "")]);
  const removePanel = (id: string) => setPanels(p => p.filter(x => x.id !== id));
  const setModel = (id: string, modelId: string) => setPanels(p => p.map(x => x.id === id ? { ...x, modelId } : x));

  const run = async () => {
    if (!prompt.trim() || running) return;
    setRunning(true);
    setPanels(p => p.map(x => ({ ...x, text: "", streaming: true, error: undefined, tokensOut: 0, latencyMs: 0, costUsd: 0 })));

    await Promise.all(panels.map(panel => {
      const t0 = Date.now();
      return streamChat(
        panel.modelId,
        system,
        [{ role: "user", content: prompt }],
        chunk => setPanels(prev => prev.map(x => x.id === panel.id ? { ...x, text: x.text + chunk } : x)),
        result => setPanels(prev => prev.map(x => x.id === panel.id ? {
          ...x, streaming: false, tokensOut: result.tokensOut, costUsd: result.costUsd, latencyMs: Date.now() - t0,
        } : x)),
        err => setPanels(prev => prev.map(x => x.id === panel.id ? { ...x, streaming: false, error: err } : x)),
      );
    }));
    setRunning(false);
  };

  const anyStreaming = panels.some(p => p.streaming);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      {/* Top bar */}
      <div style={{ padding: "16px 24px", borderBottom: "1px solid var(--line-soft)", background: "var(--ink-900)", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <textarea className="text-in area" rows={2} style={{ flex: 1, resize: "none" }}
            placeholder="Prompt to compare across models… (⌘+Enter to run)"
            value={prompt} onChange={e => setPrompt(e.target.value)}
            onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); run(); } }}
            disabled={anyStreaming} />
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button className="btn btn-primary" onClick={run} disabled={!prompt.trim() || anyStreaming} style={{ whiteSpace: "nowrap" }}>
              {anyStreaming ? <><Loader2 size={13} className="spin" /> Running…</> : <><Play size={13} /> Run all</>}
            </button>
            <button className="btn btn-ghost" onClick={addPanel} disabled={anyStreaming} style={{ whiteSpace: "nowrap" }}>
              <Plus size={13} /> Add model
            </button>
          </div>
        </div>
        <input className="text-in" placeholder="System prompt (optional)" value={system} onChange={e => setSystem(e.target.value)} style={{ fontSize: 12 }} disabled={anyStreaming} />
      </div>

      {/* Panels */}
      <div style={{ flex: 1, display: "flex", overflowX: "auto", overflowY: "hidden", gap: 0 }}>
        {panels.map((panel, idx) => (
          <div key={panel.id} style={{ flex: "0 0 340px", minWidth: 280, display: "flex", flexDirection: "column", borderRight: idx < panels.length - 1 ? "1px solid var(--line-soft)" : "none" }}>
            {/* Panel header */}
            <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--line-soft)", display: "flex", alignItems: "center", gap: 8, background: "var(--ink-850)" }}>
              <select className="select sm" style={{ flex: 1 }} value={panel.modelId} onChange={e => setModel(panel.id, e.target.value)} disabled={anyStreaming}>
                <option value="">— pick model —</option>
                {models.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              {panels.length > 2 && (
                <button className="icon-btn" onClick={() => removePanel(panel.id)} disabled={anyStreaming} title="Remove panel"><Trash2 size={12} /></button>
              )}
            </div>
            {/* Stats */}
            {(panel.tokensOut > 0 || panel.latencyMs > 0) && (
              <div style={{ padding: "4px 14px", fontSize: 11, color: "var(--paper-faint)", background: "var(--ink-850)", display: "flex", gap: 12, borderBottom: "1px solid var(--line-soft)" }}>
                <span>{panel.tokensOut} tok</span>
                <span>{(panel.latencyMs / 1000).toFixed(1)}s</span>
                <span>${panel.costUsd.toFixed(5)}</span>
              </div>
            )}
            {/* Body */}
            <div style={{ flex: 1, overflowY: "auto", padding: "18px 18px" }}>
              {!panel.text && !panel.streaming && !panel.error && (
                <p style={{ color: "var(--paper-faint)", fontSize: 13 }}>Awaiting run…</p>
              )}
              {panel.error && <div className="alert alert-error">{panel.error}</div>}
              {panel.text && <div className="chat-response"><Markdown text={panel.text} /></div>}
              {panel.streaming && !panel.text && <Loader2 size={16} className="spin" style={{ color: "var(--paper-faint)" }} />}
              {panel.streaming && <span className="caret" />}
            </div>
          </div>
        ))}
        {panels.length === 0 && (
          <div className="view-empty" style={{ flex: 1, marginTop: 80 }}>
            <div className="glyph">⚖️</div>
            <h2>Compare models</h2>
            <p>Add two or more models and run the same prompt simultaneously to compare outputs.</p>
          </div>
        )}
      </div>
    </div>
  );
}
