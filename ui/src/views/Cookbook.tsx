import { useEffect, useState } from "react";
import { Download, Trash2, CheckCircle2, Loader2, Cpu, MemoryStick, Wifi, WifiOff } from "lucide-react";
import type { LocalModel, OllamaStatus } from "@founder/shared";
import { api } from "../api";

interface DownloadState { progress: string; done: boolean; error?: string; }

const RAM_PRESETS = [
  { label: "8 GB RAM", maxGb: 5 },
  { label: "16 GB RAM", maxGb: 10 },
  { label: "32 GB RAM", maxGb: 22 },
  { label: "64 GB+ RAM", maxGb: 9999 },
];

export function CookbookView() {
  const [status, setStatus]     = useState<OllamaStatus | null>(null);
  const [models, setModels]     = useState<LocalModel[]>([]);
  const [ramFilter, setRamFilter] = useState(3);
  const [search, setSearch]     = useState("");
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const [removing, setRemoving] = useState<string | null>(null);
  const [loading, setLoading]   = useState(true);

  const refresh = async () => {
    setLoading(true);
    try {
      const [s, ms] = await Promise.all([api.ollamaStatus(), api.localModels()]);
      setStatus(s); setModels(ms);
    } catch { /* */ } finally { setLoading(false); }
  };

  useEffect(() => { refresh(); }, []);

  const pull = async (modelId: string) => {
    setDownloads(d => ({ ...d, [modelId]: { progress: "Starting…", done: false } }));
    try {
      const res = await fetch("/api/local/pull", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId }),
      });
      if (!res.ok || !res.body) throw new Error(await res.text());
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const d = JSON.parse(line.slice(6));
              if (d.status) setDownloads(prev => ({ ...prev, [modelId]: { progress: d.status, done: false } }));
              if (d.done) setDownloads(prev => ({ ...prev, [modelId]: { progress: "Installed", done: true } }));
            } catch { /* */ }
          }
        }
      }
      await refresh();
    } catch (e: any) {
      setDownloads(d => ({ ...d, [modelId]: { progress: "", done: false, error: e?.message ?? "Download failed" } }));
    }
  };

  const remove = async (modelId: string) => {
    if (!window.confirm(`Remove ${modelId}?`)) return;
    setRemoving(modelId);
    try { await api.removeLocalModel(modelId); await refresh(); } catch { /* */ } finally { setRemoving(null); }
  };

  const preset = RAM_PRESETS[ramFilter];
  const visible = models.filter(m => {
    if (m.sizeGb > preset.maxGb) return false;
    if (search && !m.name.toLowerCase().includes(search.toLowerCase()) && !m.family.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });
  const installed = visible.filter(m => m.installed);
  const available = visible.filter(m => !m.installed);

  return (
    <div style={{ height: "100%", overflowY: "auto", padding: "28px 36px" }}>
      {/* Status bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Model Cookbook</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: status?.running ? "var(--green)" : "var(--paper-faint)" }}>
          {status?.running ? <Wifi size={13} /> : <WifiOff size={13} />}
          {status === null ? "Checking…" : status.running ? `Ollama ${status.version ?? "running"}` : "Ollama not running"}
        </div>
        <button className="btn btn-ghost sm" onClick={refresh}>{loading ? <Loader2 size={12} className="spin" /> : "Refresh"}</button>
      </div>

      {!status?.running && (
        <div className="alert alert-error" style={{ marginBottom: 20 }}>
          Ollama is not running. Install it from <strong>ollama.ai</strong> and run <code>ollama serve</code> to use local models.
        </div>
      )}

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 24, flexWrap: "wrap" }}>
        <input className="text-in" placeholder="Search models…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: 220 }} />
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <MemoryStick size={13} style={{ color: "var(--paper-faint)" }} />
          {RAM_PRESETS.map((p, i) => (
            <button key={i} className={`btn btn-ghost sm${ramFilter === i ? " active" : ""}`} onClick={() => setRamFilter(i)}>{p.label}</button>
          ))}
        </div>
      </div>

      {/* Installed */}
      {installed.length > 0 && (
        <>
          <div className="shead" style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <CheckCircle2 size={13} style={{ color: "var(--green)" }} /> Installed ({installed.length})
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 12, marginBottom: 28 }}>
            {installed.map(m => <ModelCard key={m.id} model={m} dl={downloads[m.id]} onPull={pull} onRemove={remove} removing={removing === m.id} />)}
          </div>
        </>
      )}

      {/* Available */}
      <div className="shead" style={{ marginBottom: 12 }}>
        <Cpu size={13} /> Available for {preset.label} ({available.length})
      </div>
      {available.length === 0 && <p style={{ color: "var(--paper-faint)", fontSize: 13 }}>No models match your filter.</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 12 }}>
        {available.map(m => <ModelCard key={m.id} model={m} dl={downloads[m.id]} onPull={pull} onRemove={remove} removing={removing === m.id} />)}
      </div>
    </div>
  );
}

function ModelCard({ model, dl, onPull, onRemove, removing }: {
  model: LocalModel;
  dl?: DownloadState;
  onPull: (id: string) => void;
  onRemove: (id: string) => void;
  removing: boolean;
}) {
  const busy = dl && !dl.done && !dl.error;
  return (
    <div className="skill-card" style={{ cursor: "default" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{model.name}</div>
          <div style={{ fontSize: 11, color: "var(--paper-faint)" }}>{model.family} · {model.params} · {model.sizeGb} GB</div>
        </div>
        {model.installed && (
          <button className="icon-btn" onClick={() => onRemove(model.id)} disabled={removing} title="Remove">
            {removing ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
          </button>
        )}
      </div>
      <p style={{ fontSize: 12, color: "var(--paper-dim)", marginBottom: 10, lineHeight: 1.5 }}>{model.description}</p>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 10 }}>
        {model.tags.map(t => <span key={t} className="tag">{t}</span>)}
      </div>
      <div style={{ fontSize: 11, color: "var(--paper-faint)", marginBottom: 8 }}>
        Context: {(model.contextWindow / 1000).toFixed(0)}k tokens
        {model.installedSizeGb ? ` · ${model.installedSizeGb.toFixed(1)} GB on disk` : ""}
      </div>
      {dl?.error && <div className="alert alert-error" style={{ marginBottom: 6, padding: "4px 8px", fontSize: 11 }}>{dl.error}</div>}
      {model.installed
        ? <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--green)" }}><CheckCircle2 size={12} /> Installed</div>
        : (
          <button className="btn btn-primary sm" onClick={() => onPull(model.id)} disabled={!!busy}>
            {busy ? <><Loader2 size={12} className="spin" /> {dl?.progress ?? "Downloading…"}</> : <><Download size={12} /> Download</>}
          </button>
        )}
    </div>
  );
}
