import { useEffect, useMemo, useRef, useState } from "react";
import { Settings as Cog, Check, X, Loader2, KeyRound, Cpu, DollarSign, Sliders, HardDrive, RefreshCw, Download, Trash2, Sun, Moon, Monitor, Eye, EyeOff, Wrench, Lock, Layers, Users, Plus, ShieldCheck, UserPlus, Pencil, Crown, ChevronDown, HelpCircle, AlertTriangle, Paintbrush, Upload, RotateCcw, GitBranch, Save, Search, Clock, UserRound, Github, Star, GitFork, CircleDot, ExternalLink, History, GitCommitHorizontal } from "lucide-react";
import {
  getStoredTheme, saveTheme, type Theme,
  PRESET_THEMES, THEME_VARS_META,
  type PresetTheme, type ThemeVarKey, type CustomThemeVars,
  getCustomTheme, saveCustomTheme, clearCustomTheme, applyCustomTheme, readVar,
} from "../theme";
import type { AboutInfo, Agent, AppVersion, AuthUser, Division, LocalModel, ModelInfo, OllamaStatus, ProviderPublic, Settings } from "@founder/shared";
import { api, type SettingsBundle, setAuthToken, getAuthToken } from "../api";
import { notifSuccess, notifInfo } from "../notif";

type Tab = "providers" | "models" | "pricing" | "general" | "local" | "tools" | "auth" | "versionControl" | "about";

export function SettingsView({
  agents,
  divisions,
  onChanged,
}: {
  agents: Agent[];
  divisions: Division[];
  onChanged: () => void;
}) {
  const [tab, setTab] = useState<Tab>("providers");
  const [bundle, setBundle] = useState<SettingsBundle | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const load = () => api.settings().then(setBundle).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (pageRef.current) pageRef.current.scrollTop = 0;
  }, [tab]);

  if (!bundle) {
    return <div className="page"><div className="view-empty"><Loader2 className="spin" /></div></div>;
  }

  const patch = async (p: Partial<Settings>) => {
    const next = await api.updateSettings(p);
    setBundle((b) => (b ? { ...b, settings: next } : b));
    onChanged();
  };

  return (
    <div ref={pageRef} className="page page-scroll has-subtabs">
      <header className="page-head">
        <h2><Cog size={18} /> Settings</h2>
        <p>Bring your own keys. Route any agent to any model. Track price per token.</p>
      </header>

      <div className="subtabs">
        <Sub id="providers" tab={tab} set={setTab} icon={KeyRound} label="Providers" />
        <Sub id="models" tab={tab} set={setTab} icon={Cpu} label="Models" />
        <Sub id="pricing" tab={tab} set={setTab} icon={DollarSign} label="Pricing" />
        <Sub id="general" tab={tab} set={setTab} icon={Sliders} label="General" />
        <Sub id="local" tab={tab} set={setTab} icon={HardDrive} label="Local" />
        <Sub id="tools" tab={tab} set={setTab} icon={Wrench} label="Tools" />
        <Sub id="auth" tab={tab} set={setTab} icon={Lock} label="Auth" />
        <Sub id="versionControl" tab={tab} set={setTab} icon={GitBranch} label="Version Control" />
        <Sub id="about" tab={tab} set={setTab} icon={UserRound} label="About ME" />
      </div>

      <div className="settings-panel">
        {tab === "providers" && <Providers providers={bundle.providers} settings={bundle.settings} patch={patch} onChanged={() => { load(); onChanged(); }} />}
        {tab === "models" && <Models bundle={bundle} agents={agents} divisions={divisions} patch={patch} />}
        {tab === "pricing" && <Pricing models={bundle.models} />}
        {tab === "general" && <General settings={bundle.settings} patch={patch} />}
        {tab === "local" && <Local onChanged={onChanged} />}
        {tab === "tools" && <Tools settings={bundle.settings} patch={patch} />}
        {tab === "auth" && <Auth />}
        {tab === "versionControl" && <VersionControl onChanged={onChanged} />}
        {tab === "about" && <AboutMe />}
      </div>
    </div>
  );
}

function Sub({ id, tab, set, icon: Icon, label }: any) {
  return (
    <button className={`subtab ${tab === id ? "active" : ""}`} onClick={() => set(id)}>
      <Icon size={14} /> {label}
    </button>
  );
}

function Providers({ providers, settings, patch, onChanged }: {
  providers: ProviderPublic[];
  settings: Settings;
  patch: (p: Partial<Settings>) => void;
  onChanged: () => void;
}) {
  const [addOpen, setAddOpen] = useState(false);

  const handleDelete = async (kind: string) => {
    if (!confirm("Delete this provider and all its models? This cannot be undone.")) return;
    await api.deleteCustomProvider(kind);
    notifInfo("Provider deleted", kind);
    onChanged();
  };

  return (
    <>
      <div className="prov-list">
        {providers.map((p) => (
          <ProviderRow
            key={p.kind}
            p={p}
            settings={settings}
            patch={patch}
            onChanged={onChanged}
            onDelete={p.isCustom ? () => handleDelete(p.kind) : undefined}
          />
        ))}
        <button
          className="btn btn-ghost"
          style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 7, marginTop: 4 }}
          onClick={() => setAddOpen(true)}
        >
          <Plus size={14} /> Add Provider
        </button>
      </div>
      {addOpen && (
        <AddProviderModal
          onClose={() => setAddOpen(false)}
          onSaved={(providers) => { setAddOpen(false); onChanged(); }}
        />
      )}
    </>
  );
}

function ProviderRow({ p, settings, patch, onChanged, onDelete }: {
  p: ProviderPublic;
  settings: Settings;
  patch: (p: Partial<Settings>) => void;
  onChanged: () => void;
  onDelete?: () => void;
}) {
  const [key, setKey] = useState("");
  const [editingKey, setEditingKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState(p.baseUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [showModels, setShowModels] = useState(false);
  const [testModel, setTestModel] = useState(p.models[0]?.id ?? "");
  const [showSpoofInfo, setShowSpoofInfo] = useState(false);
  const modelsRef = useRef<HTMLDivElement>(null);

  const isAgentRouter = p.kind === "agent-router";
  const spoofOn = settings.agentRouterSpoof ?? true;

  useEffect(() => {
    if (!showModels) return;
    const handler = (e: MouseEvent) => {
      if (modelsRef.current && !modelsRef.current.contains(e.target as Node)) setShowModels(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showModels]);
  const savedKeyPreview = p.hasKey && !key && !editingKey && revealedKey === null
    ? p.maskedKey ?? "Key saved"
    : "";

  const toggleReveal = async () => {
    if (revealedKey !== null) { setRevealedKey(null); return; }
    setRevealing(true);
    try {
      const { key: raw } = await api.revealProviderKey(p.kind);
      setRevealedKey(raw ?? "");
    } finally {
      setRevealing(false);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      await api.setProvider(p.kind, { apiKey: key || undefined, baseUrl: baseUrl || undefined });
      setKey("");
      setEditingKey(false);
      setRevealedKey(null);
      notifSuccess("Provider saved", p.label);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const deleteKey = async () => {
    if (!confirm(`Remove the saved API key for ${p.label}?`)) return;
    setBusy(true);
    try {
      await api.deleteProviderKey(p.kind);
      setKey("");
      setEditingKey(false);
      setRevealedKey(null);
      notifInfo("API key removed", p.label);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const runTest = async () => {
    setBusy(true);
    setTest(null);
    try {
      const r = await api.testProvider(p.kind, testModel || undefined);
      setTest({ ok: r.ok, msg: r.ok ? `ok — "${r.sample}"` : r.error ?? "failed" });
    } catch (e) {
      setTest({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="prov-card">
      <div className="prov-head">
        <div className="prov-name" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {p.label}
          {isAgentRouter && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowSpoofInfo(true)}
              title="About AgentRouter client spoofing"
              style={{ width: 20, height: 20, color: spoofOn ? "var(--accent)" : "var(--paper-faint)" }}
            >
              <HelpCircle size={14} />
            </button>
          )}
        </div>
        <span className={`keychip ${p.hasKey ? "on" : ""}`}>
          {p.hasKey ? <><Check size={12} /> key set</> : <><X size={12} /> no key</>}
        </span>
      </div>
      <div style={{ marginBottom: 10, position: "relative" }} ref={modelsRef}>
        {p.models.length > 0 && (
          <>
            <button
              className="btn btn-ghost sm"
              onClick={() => setShowModels(s => !s)}
              style={{ display: "flex", alignItems: "center", gap: 6 }}
            >
              <Cpu size={12} />
              Models ({p.models.length})
              <ChevronDown size={11} style={{ transition: "transform 0.15s", transform: showModels ? "rotate(180deg)" : "" }} />
            </button>
            {showModels && (
              <div style={{
                position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 200,
                minWidth: 320, maxHeight: 280, overflowY: "auto",
                background: "var(--ink-850)", border: "1px solid var(--line-soft)",
                borderRadius: 10, boxShadow: "0 8px 32px rgba(0,0,0,0.45)",
                padding: "6px 4px",
              }}>
                {p.models.map((m) => (
                  <div key={m.id} style={{
                    display: "flex", alignItems: "baseline", justifyContent: "space-between",
                    gap: 12, padding: "5px 10px", borderRadius: 6,
                  }}>
                    <span style={{ fontSize: 12, color: "var(--paper)", whiteSpace: "nowrap" }}>{m.label}</span>
                    <code style={{ fontSize: 10, color: "var(--paper-faint)", flexShrink: 0 }}>{m.id}</code>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <label className="field">
        <span>Base URL</span>
        <input
          className="text-in"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder={p.baseUrl ?? "https://…"}
        />
      </label>
      <label className="field">
        <span>API key</span>
        <div className="key-input-wrap">
          <input
            className="text-in"
            type={key ? "password" : "text"}
            value={key || (revealedKey !== null ? revealedKey : savedKeyPreview)}
            readOnly={revealedKey !== null && !key}
            onFocus={() => {
              if (p.hasKey && !key && revealedKey === null) setEditingKey(true);
            }}
            onBlur={() => {
              if (!key) setEditingKey(false);
            }}
            onChange={(e) => { if (revealedKey === null) setKey(e.target.value); }}
            placeholder={revealedKey === null ? "Enter API key" : ""}
            autoComplete="off"
            spellCheck={false}
          />
          {p.hasKey && !key && (
            <div className="key-badges">
              <span className="key-set-badge"><Check size={11} /> saved</span>
              <button
                className="key-eye-btn"
                onClick={toggleReveal}
                disabled={revealing}
                title={revealedKey !== null ? "Hide key" : "Reveal full key"}
                type="button"
              >
                {revealing ? <Loader2 size={12} className="spin" /> : revealedKey !== null ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>
            </div>
          )}
        </div>
        {p.hasKey && !key && revealedKey === null && (
          <span className="key-hint">Leave blank to keep the current key. Enter a new key to replace it.</span>
        )}
      </label>
      <div className="prov-actions">
        <button className="btn btn-primary sm" disabled={busy} onClick={save}>Save</button>
        {p.models.length > 0 && (
          <select
            className="select sm"
            value={testModel}
            onChange={(e) => setTestModel(e.target.value)}
            disabled={busy}
            title="Model to test"
            style={{ maxWidth: 200 }}
          >
            {p.models.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        )}
        <button className="btn btn-ghost sm" disabled={busy || !p.hasKey} onClick={runTest}>
          {busy ? <Loader2 size={13} className="spin" /> : "Test"}
        </button>
        {p.hasKey && (
          <button className="btn btn-danger sm" disabled={busy} onClick={deleteKey} title="Remove saved API key">
            <Trash2 size={12} /> Delete Key
          </button>
        )}
        {onDelete && (
          <button className="btn btn-danger sm" disabled={busy} onClick={onDelete} title="Remove this custom provider">
            <Trash2 size={12} /> Delete Provider
          </button>
        )}
        {test && <span className={test.ok ? "test-ok" : "test-bad"}>{test.msg}</span>}
      </div>

      {isAgentRouter && showSpoofInfo && (
        <div className="overlay" onClick={() => setShowSpoofInfo(false)}>
          <div className="roster" style={{ width: "min(540px, 100%)" }} onClick={(e) => e.stopPropagation()}>
            <div className="roster-head">
              <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><HelpCircle size={16} /> AgentRouter client spoofing</h3>
              <button className="icon-btn" onClick={() => setShowSpoofInfo(false)} title="Close"><X size={16} /></button>
            </div>
            <div className="roster-body" style={{ display: "flex", flexDirection: "column", gap: 11 }}>
              <p style={{ fontSize: 12.5, lineHeight: 1.5, color: "var(--paper-dim)", margin: 0 }}>
                AgentRouter only accepts an allowlist of “official” clients (Claude Code, Codex CLI…). It
                fingerprints callers by their HTTP headers and rejects everything else with
                <code> unauthorized client detected</code> — even with a valid key and balance.
              </p>

              <div style={{ background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 8, padding: "9px 12px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--paper)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Why we do this
                </div>
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, lineHeight: 1.45, color: "var(--paper-dim)", display: "flex", flexDirection: "column", gap: 2 }}>
                  <li>You paid for AgentRouter credits and want to spend them in this app.</li>
                  <li>AgentRouter is built for a few approved tools, not custom apps like this.</li>
                  <li>Without spoofing, your funded key is blocked — you can’t use what you bought.</li>
                  <li>So we send an approved client’s signature, and your account works here.</li>
                </ul>
              </div>

              <div>
                <p style={{ fontSize: 12.5, lineHeight: 1.5, color: "var(--paper-dim)", margin: "0 0 6px" }}>
                  We attach the <strong>Codex CLI</strong> header signature to every request:
                </p>
                <pre style={{ fontSize: 11, background: "var(--ink-900)", border: "1px solid var(--line-soft)", borderRadius: 8, padding: "8px 10px", overflowX: "auto", margin: 0, color: "var(--paper-faint)" }}>
{`User-Agent: codex_cli_rs/0.101.0 (...)
Originator:  codex_cli_rs
Version:     0.101.0`}
                </pre>
              </div>

              <div style={{ display: "flex", gap: 9, padding: "9px 12px", background: "color-mix(in srgb, var(--danger) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--danger) 40%, transparent)", borderRadius: 8 }}>
                <AlertTriangle size={15} style={{ color: "var(--danger)", flexShrink: 0, marginTop: 1 }} />
                <span style={{ fontSize: 11.5, lineHeight: 1.45, color: "var(--paper-dim)" }}>
                  This circumvents AgentRouter’s policy and likely violates their ToS — they may
                  <strong> suspend or ban your account</strong>. Use at your own risk.
                </span>
              </div>

              <div className="tool-toggle-row">
                <div className="tool-toggle-info">
                  <div className="tool-toggle-label">Spoof allowlisted client</div>
                  <div className="tool-toggle-sub">
                    {spoofOn
                      ? "On — requests carry the Codex CLI signature."
                      : "Off — plain key; will be rejected as “unauthorized client.”"}
                  </div>
                </div>
                <button
                  className={`toggle-btn ${spoofOn ? "on" : ""}`}
                  onClick={() => patch({ agentRouterSpoof: !spoofOn })}
                  title={spoofOn ? "Turn spoofing off" : "Turn spoofing on"}
                >
                  <span className="toggle-knob" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Add Provider Modal -------------------------------------------------------

const toSlug = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

interface NewModel { id: string; label: string; contextWindow: string; priceInPerM: string; priceOutPerM: string; }
const emptyModel = (): NewModel => ({ id: "", label: "", contextWindow: "4096", priceInPerM: "0", priceOutPerM: "0" });

function AddProviderModal({ onClose, onSaved }: { onClose: () => void; onSaved: (providers: ProviderPublic[]) => void }) {
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState("");
  const [kindTouched, setKindTouched] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<NewModel[]>([emptyModel()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLabelChange = (v: string) => {
    setLabel(v);
    if (!kindTouched) setKind(toSlug(v));
  };

  const updateModel = (i: number, field: keyof NewModel, value: string) => {
    setModels((ms) => ms.map((m, idx) => idx === i ? { ...m, [field]: value } : m));
  };

  const addModelRow = () => setModels((ms) => [...ms, emptyModel()]);
  const removeModelRow = (i: number) => setModels((ms) => ms.filter((_, idx) => idx !== i));

  const save = async () => {
    setError(null);
    if (!label.trim()) return setError("Provider name is required.");
    if (!kind.trim()) return setError("Provider ID is required.");
    if (!baseUrl.trim()) return setError("Base URL is required.");
    setBusy(true);
    try {
      const parsedModels = models
        .filter((m) => m.id.trim())
        .map((m) => ({
          id: m.id.trim(),
          label: m.label.trim() || m.id.trim(),
          contextWindow: parseInt(m.contextWindow) || 4096,
          priceInPerM: parseFloat(m.priceInPerM) || 0,
          priceOutPerM: parseFloat(m.priceOutPerM) || 0,
        }));
      const updated = await api.createProvider({
        kind: kind.trim(),
        label: label.trim(),
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
        models: parsedModels,
      });
      notifSuccess("Provider added", label.trim());
      onSaved(updated);
    } catch (e: any) {
      setError(e?.message ?? "Failed to save provider.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="roster" style={{ width: "min(600px, 100%)", maxHeight: "90vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
        <div className="roster-head">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><Plus size={16} /> Add Provider</h3>
          <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>
        <div className="roster-body" style={{ display: "flex", flexDirection: "column", gap: 14, overflowY: "auto" }}>
          <p style={{ fontSize: 12, color: "var(--paper-faint)", margin: 0 }}>
            Any OpenAI-compatible endpoint — local models, private deployments, or third-party gateways.
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label className="field">
              <span>Provider name</span>
              <input className="text-in" value={label} onChange={(e) => handleLabelChange(e.target.value)} placeholder="e.g. My LLM" autoFocus />
            </label>
            <label className="field">
              <span>Provider ID <span style={{ fontSize: 10, color: "var(--paper-faint)" }}>(auto-generated slug)</span></span>
              <input
                className="text-in"
                value={kind}
                onChange={(e) => { setKindTouched(true); setKind(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }}
                placeholder="my-llm"
                spellCheck={false}
              />
            </label>
          </div>

          <label className="field">
            <span>Base URL</span>
            <input className="text-in" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" spellCheck={false} />
          </label>

          <label className="field">
            <span>API key <span style={{ fontSize: 10, color: "var(--paper-faint)" }}>(optional)</span></span>
            <input className="text-in" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Leave blank if no auth required" autoComplete="off" />
          </label>

          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--paper)" }}>Models</span>
              <button className="btn btn-ghost sm" onClick={addModelRow} style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <Plus size={12} /> Add model
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {models.map((m, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 80px 72px 72px auto", gap: 6, alignItems: "end" }}>
                  <label className="field" style={{ margin: 0 }}>
                    {i === 0 && <span style={{ fontSize: 11 }}>Model ID</span>}
                    <input className="text-in" value={m.id} onChange={(e) => updateModel(i, "id", e.target.value)} placeholder="e.g. llama-3" spellCheck={false} />
                  </label>
                  <label className="field" style={{ margin: 0 }}>
                    {i === 0 && <span style={{ fontSize: 11 }}>Display name</span>}
                    <input className="text-in" value={m.label} onChange={(e) => updateModel(i, "label", e.target.value)} placeholder="e.g. Llama 3" />
                  </label>
                  <label className="field" style={{ margin: 0 }}>
                    {i === 0 && <span style={{ fontSize: 11 }}>Context</span>}
                    <input className="text-in" type="number" value={m.contextWindow} onChange={(e) => updateModel(i, "contextWindow", e.target.value)} />
                  </label>
                  <label className="field" style={{ margin: 0 }}>
                    {i === 0 && <span style={{ fontSize: 11 }}>$/M in</span>}
                    <input className="text-in" type="number" step="0.01" value={m.priceInPerM} onChange={(e) => updateModel(i, "priceInPerM", e.target.value)} />
                  </label>
                  <label className="field" style={{ margin: 0 }}>
                    {i === 0 && <span style={{ fontSize: 11 }}>$/M out</span>}
                    <input className="text-in" type="number" step="0.01" value={m.priceOutPerM} onChange={(e) => updateModel(i, "priceOutPerM", e.target.value)} />
                  </label>
                  <button
                    className="icon-btn"
                    onClick={() => removeModelRow(i)}
                    style={{ marginTop: i === 0 ? 18 : 0, color: "var(--paper-faint)" }}
                    title="Remove model"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {error && (
            <div style={{ fontSize: 12, color: "var(--danger)", background: "color-mix(in srgb, var(--danger) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--danger) 30%, transparent)", borderRadius: 6, padding: "7px 10px" }}>
              {error}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 4 }}>
            <button className="btn btn-ghost sm" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="btn btn-primary sm" onClick={save} disabled={busy || !label || !kind || !baseUrl}>
              {busy ? <Loader2 size={13} className="spin" /> : <><Plus size={13} /> Add Provider</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

type RoutingTab = "division" | "agent";

function Models({
  bundle,
  agents,
  divisions,
  patch,
}: {
  bundle: SettingsBundle;
  agents: Agent[];
  divisions: Division[];
  patch: (p: Partial<Settings>) => void;
}) {
  const { settings, models, providers } = bundle;
  const providerLabel = (kind: string) => providers.find((p) => p.kind === kind)?.label ?? kind;
  const [q, setQ] = useState("");
  const [routingTab, setRoutingTab] = useState<RoutingTab>("division");
  const overrides = settings.agentModels;

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return term
      ? agents.filter((a) =>
          a.name.toLowerCase().includes(term) ||
          a.division.toLowerCase().includes(term) ||
          a.description?.toLowerCase().includes(term)
        )
      : agents;
  }, [q, agents]);

  const saveAgentModel = (agentId: string, modelId: string) => {
    const next = { ...overrides };
    if (!modelId) delete next[agentId];
    else next[agentId] = modelId;
    patch({ agentModels: next });
  };

  const applyDefaultToAll = () => {
    const next: Record<string, string> = {};
    for (const a of agents) next[a.id] = settings.defaultModel;
    patch({ agentModels: next });
  };

  const overrideCount = Object.keys(overrides).length;
  const divisionOverrideCount = Object.values(settings.divisionModels ?? {}).filter(Boolean).length;

  return (
    <div>
      <div className="setting-grid">
        <ModelPick label="Planner model (Chief of Staff)" value={settings.plannerModel} models={models} providerLabel={providerLabel} onChange={(v) => patch({ plannerModel: v })} />
        <ModelPick label="Default agent model" value={settings.defaultModel} models={models} providerLabel={providerLabel} onChange={(v) => patch({ defaultModel: v })} />
        <label className="field">
          <span>Mission budget cap (USD)</span>
          <input className="text-in" type="number" step="0.5" defaultValue={settings.missionBudgetUsd} onBlur={(e) => patch({ missionBudgetUsd: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Hand-off delay (ms) — the "harmony" pacing between agents</span>
          <input className="text-in" type="number" step="100" defaultValue={settings.handoffDelayMs} onBlur={(e) => patch({ handoffDelayMs: Number(e.target.value) })} />
        </label>
      </div>
      <div className="models-apply-row">
        <button className="btn btn-ghost sm" onClick={applyDefaultToAll} title="Override every agent's model with the current default">
          Apply default model to all agents
        </button>
        {overrideCount > 0 && <span className="muted">{overrideCount} agent override(s) set.</span>}
      </div>

      {/* Routing section toggle */}
      <div className="models-routing-toggle">
        <button
          className={`models-routing-btn${routingTab === "division" ? " active" : ""}`}
          onClick={() => setRoutingTab("division")}
        >
          <Layers size={13} />
          Division routing
          {divisionOverrideCount > 0 && <span className="models-routing-badge">{divisionOverrideCount}</span>}
        </button>
        <button
          className={`models-routing-btn${routingTab === "agent" ? " active" : ""}`}
          onClick={() => setRoutingTab("agent")}
        >
          <Users size={13} />
          Per-agent routing
          {overrideCount > 0 && <span className="models-routing-badge">{overrideCount}</span>}
        </button>
      </div>

      {routingTab === "division" && (
        <>
          <p className="muted" style={{ marginBottom: 12 }}>
            Assign a model to an entire division. Applied after checking per-agent overrides, before the global default.
          </p>
          <div className="agent-models">
            {divisions.map(div => {
              const saved = settings.divisionModels?.[div.id] ?? "";
              return (
                <DivisionModelRow
                  key={div.id}
                  division={div}
                  savedModel={saved}
                  defaultModel={settings.defaultModel}
                  models={models}
                  providerLabel={providerLabel}
                  onSave={(modelId) => {
                    const next = { ...settings.divisionModels };
                    if (!modelId) delete next[div.id]; else next[div.id] = modelId;
                    patch({ divisionModels: next });
                  }}
                />
              );
            })}
          </div>
        </>
      )}

      {routingTab === "agent" && (
        <>
          <p className="muted" style={{ marginBottom: 12 }}>
            Pick a model per agent and hit <strong>Save</strong> to lock it in. Agents without an override use the division or global default.
          </p>
          <input className="text-in" placeholder="Search agents…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
          <div className="agent-models">
            {filtered.length === 0 && <p className="muted">No agents match your search.</p>}
            {filtered.map((a) => (
              <AgentModelRow
                key={a.id}
                agent={a}
                savedModel={overrides[a.id] ?? ""}
                defaultModel={settings.defaultModel}
                models={models}
                providerLabel={providerLabel}
                divisionColor={divisions.find((d) => d.id === a.division)?.color}
                onSave={(modelId) => saveAgentModel(a.id, modelId)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function DivisionModelRow({ division, savedModel, defaultModel, models, providerLabel, onSave }: {
  division: Division; savedModel: string; defaultModel: string;
  models: ModelInfo[]; providerLabel: (k: string) => string; onSave: (m: string) => void;
}) {
  const [pending, setPending] = useState(savedModel);
  useEffect(() => { setPending(savedModel); }, [savedModel]);
  const dirty = pending !== savedModel;
  return (
    <div className="am-row">
      <div className="am-agent">
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: division.color, display: "inline-block", marginRight: 6 }} />
        <span className="am-name">{division.label}</span>
        <span className="am-div" style={{ marginLeft: 4 }}>{division.agentCount} agents</span>
      </div>
      <select className="select am-select" value={pending} onChange={(e) => setPending(e.target.value)}>
        <option value="">— inherit default —</option>
        {Object.entries(models.reduce<Record<string, ModelInfo[]>>((acc, m) => { (acc[m.provider] ??= []).push(m); return acc; }, {})).map(([prov, ms]) => (
          <optgroup key={prov} label={providerLabel(prov)}>
            {ms.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
          </optgroup>
        ))}
      </select>
      <button className={`btn btn-ghost sm${dirty ? " am-dirty" : ""}`} onClick={() => onSave(pending)} disabled={!dirty}>
        {dirty ? "Save" : "Saved"}
      </button>
    </div>
  );
}

function AgentModelRow({
  agent,
  savedModel,
  defaultModel,
  models,
  providerLabel,
  divisionColor,
  onSave,
}: {
  agent: Agent;
  savedModel: string;
  defaultModel: string;
  models: ModelInfo[];
  providerLabel: (kind: string) => string;
  divisionColor?: string;
  onSave: (modelId: string) => void;
}) {
  const [pending, setPending] = useState(savedModel);

  // Sync when parent pushes an external change (e.g. Apply to All)
  useEffect(() => { setPending(savedModel); }, [savedModel]);

  const isDirty = pending !== savedModel;

  return (
    <div className="am-row">
      <span className="am-name">{agent.emoji} {agent.name}</span>
      <span className="am-div" style={{ color: divisionColor }}>{agent.division}</span>
      <select
        className="select sm"
        value={pending}
        onChange={(e) => setPending(e.target.value)}
      >
        <option value="">Default ({defaultModel})</option>
        {groupByProvider(models).map(({ kind, items }) => (
          <optgroup key={kind} label={providerLabel(kind)}>
            {items.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </optgroup>
        ))}
      </select>
      <button
        className={`btn sm ${isDirty ? "btn-primary" : "btn-ghost"}`}
        disabled={!isDirty}
        onClick={() => onSave(pending)}
        title={isDirty ? "Save this agent's model" : "No unsaved changes"}
      >
        <Check size={12} /> Save
      </button>
    </div>
  );
}

function groupByProvider(models: ModelInfo[]): { kind: string; items: ModelInfo[] }[] {
  const order: string[] = [];
  const map = new Map<string, ModelInfo[]>();
  for (const m of models) {
    if (!map.has(m.provider)) { map.set(m.provider, []); order.push(m.provider); }
    map.get(m.provider)!.push(m);
  }
  return order.map((kind) => ({ kind, items: map.get(kind)! }));
}

function fmt(n: number) {
  return n < 1 ? `$${n.toFixed(2)}` : `$${n}`;
}

function ModelPick({
  label,
  value,
  models,
  providerLabel,
  onChange,
}: {
  label: string;
  value: string;
  models: ModelInfo[];
  providerLabel: (kind: string) => string;
  onChange: (v: string) => void;
}) {
  const groups = groupByProvider(models);
  return (
    <label className="field">
      <span>{label}</span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {groups.map(({ kind, items }) => (
          <optgroup key={kind} label={providerLabel(kind)}>
            {items.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {fmt(m.priceInPerM)} in / {fmt(m.priceOutPerM)} out per M
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function Pricing({ models }: { models: ModelInfo[] }) {
  const provs = [...new Set(models.map((m) => m.provider))];
  return (
    <div>
      <p className="muted" style={{ marginBottom: 12 }}>USD per million tokens. Used for the live budget meter. Edit in <code>server/src/providers/catalog.ts</code> to match your contract.</p>
      {provs.map((pr) => (
        <div key={pr} className="price-block">
          <div className="cat-label">{pr}</div>
          <table className="price-table">
            <thead>
              <tr><th>Model</th><th>Context</th><th>Input $/M</th><th>Output $/M</th></tr>
            </thead>
            <tbody>
              {models.filter((m) => m.provider === pr).map((m) => (
                <tr key={m.id}>
                  <td>{m.label} <code>{m.id}</code></td>
                  <td>{(m.contextWindow / 1000).toFixed(0)}K</td>
                  <td className="tcost">${m.priceInPerM.toFixed(2)}</td>
                  <td className="tcost">${m.priceOutPerM.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

// ── Theme section ─────────────────────────────────────────────────────────────

function ThemeSection() {
  const stored = getCustomTheme();
  const [activeId,    setActiveId]    = useState<string | null>(stored?.id ?? null);
  const [editVars,    setEditVars]    = useState<Partial<CustomThemeVars>>(() => {
    if (stored) return stored.vars;
    // seed from currently computed values so the pickers show correct colours
    const live: Partial<CustomThemeVars> = {};
    THEME_VARS_META.forEach(({ key }) => {
      live[key] = readVar(key as ThemeVarKey) || "";
    });
    return live;
  });
  const [customOpen,  setCustomOpen]  = useState(false);
  const [importError, setImportError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // Apply a full preset
  const applyPreset = (preset: PresetTheme) => {
    setActiveId(preset.id);
    setEditVars(preset.vars);
    saveCustomTheme(preset);
  };

  // Live-update a single variable
  const updateVar = (key: ThemeVarKey, value: string) => {
    const next = { ...editVars, [key]: value } as CustomThemeVars;
    setEditVars(next);
    setActiveId("custom");
    document.documentElement.style.setProperty(key, value);
    saveCustomTheme({ id: "custom", name: "Custom", emoji: "🎨", vars: next });
  };

  // Reset to CSS defaults (remove all inline overrides)
  const handleReset = () => {
    clearCustomTheme();
    setActiveId(null);
    // re-seed pickers from computed (now back to CSS class / :root defaults)
    const live: Partial<CustomThemeVars> = {};
    THEME_VARS_META.forEach(({ key }) => {
      live[key] = readVar(key as ThemeVarKey) || "";
    });
    setEditVars(live);
  };

  // Export theme as JSON download
  const handleExport = () => {
    const name = activeId === "custom" ? "custom-theme" : (activeId ?? "theme");
    const blob = new Blob([JSON.stringify({ name, vars: editVars }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${name}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  // Import theme from JSON file
  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError("");
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result as string);
        if (!parsed.vars || typeof parsed.vars !== "object") throw new Error("Invalid format");
        const imported: PresetTheme = {
          id: "custom",
          name: parsed.name ?? "Imported",
          emoji: "📥",
          vars: parsed.vars as CustomThemeVars,
        };
        applyCustomTheme(imported.vars);
        saveCustomTheme(imported);
        setActiveId("custom");
        setEditVars(imported.vars);
        setCustomOpen(true);
      } catch {
        setImportError("Invalid theme file — expected { name, vars } JSON.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // Group vars metadata by group label
  const groups = THEME_VARS_META.reduce<Record<string, typeof THEME_VARS_META>>((acc, m) => {
    (acc[m.group] ??= []).push(m);
    return acc;
  }, {});

  return (
    <div className="theme-section">

      {/* ── Presets grid ── */}
      <div className="theme-section-header">
        <Paintbrush size={14} />
        <span>Theme</span>
        {activeId && activeId !== "custom" && (
          <span className="theme-active-badge">
            {PRESET_THEMES.find(p => p.id === activeId)?.emoji ?? "🎨"}{" "}
            {PRESET_THEMES.find(p => p.id === activeId)?.name ?? activeId}
          </span>
        )}
        {activeId === "custom" && <span className="theme-active-badge">🎨 Custom</span>}
      </div>

      <div className="theme-preset-grid">
        {PRESET_THEMES.map(preset => (
          <button
            key={preset.id}
            className={`theme-preset-btn ${activeId === preset.id ? "active" : ""}`}
            onClick={() => applyPreset(preset)}
            title={preset.name}
          >
            {/* Swatch strip */}
            <div className="theme-preset-swatch">
              <span style={{ background: preset.vars["--ink-900"], flex: 2 }} />
              <span style={{ background: preset.vars["--ink-800"], flex: 1 }} />
              <span style={{ background: preset.vars["--gold"],    flex: 1 }} />
              <span style={{ background: preset.vars["--paper"],   flex: 1 }} />
            </div>
            <div className="theme-preset-label">
              <span className="theme-preset-emoji">{preset.emoji}</span>
              <span>{preset.name}</span>
            </div>
          </button>
        ))}
      </div>

      {/* ── Custom editor (collapsible) ── */}
      <button
        className="theme-customize-toggle"
        onClick={() => setCustomOpen(o => !o)}
      >
        <span>{customOpen ? "▾" : "▸"} Customize Colors</span>
        <span className="theme-customize-hint">Fine-tune every surface, text, and accent color</span>
      </button>

      {customOpen && (
        <div className="theme-editor">
          {Object.entries(groups).map(([group, items]) => (
            <div key={group} className="theme-color-group">
              <div className="theme-color-group-label">{group}</div>
              <div className="theme-color-rows">
                {items.map(({ key, label }) => {
                  const val = (editVars[key as ThemeVarKey] ?? "#000000");
                  return (
                    <label key={key} className="theme-color-row">
                      <input
                        type="color"
                        value={val.startsWith("#") ? val : "#000000"}
                        onChange={e => updateVar(key as ThemeVarKey, e.target.value)}
                        className="theme-color-input"
                        title={key}
                      />
                      <div className="theme-color-row-info">
                        <span className="theme-color-label">{label}</span>
                        <code className="theme-color-var">{key}</code>
                      </div>
                      <span
                        className="theme-color-preview"
                        style={{ background: val.startsWith("#") ? val : "#000000" }}
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Actions ── */}
      <div className="theme-actions">
        <button className="btn btn-ghost" onClick={handleExport} title="Export theme as JSON">
          <Download size={13} /> Export
        </button>
        <button className="btn btn-ghost" onClick={() => fileRef.current?.click()} title="Import theme from JSON">
          <Upload size={13} /> Import
        </button>
        <input ref={fileRef} type="file" accept=".json" style={{ display: "none" }} onChange={handleImport} />
        {activeId && (
          <button className="btn btn-ghost" onClick={handleReset} title="Reset to default theme">
            <RotateCcw size={13} /> Reset
          </button>
        )}
        {importError && <span className="theme-import-error"><AlertTriangle size={12} /> {importError}</span>}
      </div>
    </div>
  );
}

function General({ settings, patch }: { settings: Settings; patch: (p: Partial<Settings>) => void }) {
  return (
    <div className="setting-grid">

      {/* ── Theme ── */}
      <div className="field field-full">
        <ThemeSection />
      </div>

    </div>
  );
}

// ---- Local (Ollama) tab ----------------------------------------------------

function Local({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<OllamaStatus | null>(null);
  const [models, setModels] = useState<LocalModel[]>([]);
  const [downloading, setDownloading] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState("All");
  const [busy, setBusy] = useState(true);

  const refresh = async () => {
    setBusy(true);
    try {
      const [s, m] = await Promise.all([api.ollamaStatus(), api.localModels()]);
      setStatus(s);
      setModels(m);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { refresh(); }, []);

  const download = async (modelId: string) => {
    setDownloading((p) => ({ ...p, [modelId]: 0 }));
    try {
      const res = await fetch("/api/local/pull", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: modelId }),
      });
      if (!res.ok || !res.body) throw new Error("Pull request failed");

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const ev = JSON.parse(line.slice(5)) as { progress?: number; done?: boolean; error?: string };
            if (ev.error) throw new Error(ev.error);
            if (ev.progress !== undefined) setDownloading((p) => ({ ...p, [modelId]: ev.progress! }));
            if (ev.done) {
              setDownloading((p) => { const n = { ...p }; delete n[modelId]; return n; });
              await refresh();
              onChanged(); // refresh model selector too
            }
          } catch (parseErr) {
            if ((parseErr as Error).message !== "Unexpected end of JSON input") throw parseErr;
          }
        }
      }
    } catch (err) {
      alert((err as Error).message);
      setDownloading((p) => { const n = { ...p }; delete n[modelId]; return n; });
    }
  };

  const remove = async (modelId: string) => {
    if (!confirm(`Remove "${modelId}" from Ollama? This frees disk space but cannot be undone without re-downloading.`)) return;
    try {
      await api.removeLocalModel(modelId);
      await refresh();
      onChanged();
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const families = ["All", ...[...new Set(models.map((m) => m.family))].sort()];
  const installed = models.filter((m) => m.installed);
  const available = (filter === "All" ? models : models.filter((m) => m.family === filter)).filter((m) => !m.installed);

  return (
    <div>
      {/* Ollama status banner */}
      <div className={`local-status ${status?.running ? "running" : "offline"}`}>
        <div className="local-status-left">
          <span className="local-dot" />
          <div>
            <strong>{status?.running ? "Ollama is running" : "Ollama not detected"}</strong>
            {status?.running && status.version && <span className="local-version"> v{status.version}</span>}
            {!status?.running && (
              <span className="muted"> — download from <code>ollama.com</code> to run models locally</span>
            )}
          </div>
        </div>
        <button className="btn btn-ghost sm" onClick={refresh} disabled={busy}>
          {busy ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Refresh
        </button>
      </div>

      {/* Installed */}
      {installed.length > 0 && (
        <>
          <div className="cat-label" style={{ marginTop: 20 }}>Installed &amp; Ready</div>
          <p className="muted" style={{ marginBottom: 10 }}>These models are downloaded and available for agent routing in Settings → Models.</p>
          <div className="local-model-grid">
            {installed.map((m) => (
              <LocalModelCard key={m.id} model={m} progress={downloading[m.id]}
                onDownload={() => download(m.id)} onRemove={() => remove(m.id)} />
            ))}
          </div>
        </>
      )}

      {/* Available catalog */}
      <div className="cat-label" style={{ marginTop: 20 }}>Available to Download</div>
      <p className="muted" style={{ marginBottom: 10 }}>
        All local models are <strong>free</strong> — no tokens billed, no API key required. Runs entirely on your machine.
        {!status?.running && " Start Ollama first."}
      </p>

      <div className="skill-filters">
        {families.map((f) => (
          <button key={f} className={`chip-btn ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>

      <div className="local-model-grid" style={{ marginTop: 10 }}>
        {available.map((m) => (
          <LocalModelCard key={m.id} model={m} progress={downloading[m.id]}
            onDownload={() => download(m.id)} onRemove={() => remove(m.id)} />
        ))}
        {available.length === 0 && filter !== "All" && (
          <p className="muted">All {filter} models are already installed.</p>
        )}
      </div>
    </div>
  );
}

// ---- Tools tab -------------------------------------------------------------

interface ToolGuide {
  name: string;
  purpose: string;
  needs: string[];
  steps: string[];
  example: string;
}

const TOOL_GUIDES: Record<string, ToolGuide> = {
  web_search: {
    name: "Web Search",
    purpose: "Find current information on the public web, such as recent news, documentation, prices, or research sources.",
    needs: ["Agent tools turned on", "A Brave Search API key", "Web Search assigned to the agent in the Roster"],
    steps: ["Save your Brave Search key on this page.", "Turn on web_search.", "Assign Web Search to the agents that should use it."],
    example: "Ask a research agent to find the latest pricing and official documentation for a service.",
  },
  web_fetch: {
    name: "Web Fetch",
    purpose: "Open a public webpage and return its readable text. It is useful after Web Search finds a promising link.",
    needs: ["Agent tools turned on", "Web Fetch assigned to the agent", "A public HTTP or HTTPS URL", "No API key"],
    steps: ["Turn on web_fetch.", "Assign Web Fetch in the Roster.", "Give the agent a webpage URL or let it choose one from search results."],
    example: "Read an official product page and summarize its features.",
  },
  firecrawl_scrape: {
    name: "Firecrawl Scrape",
    purpose: "Read JavaScript-heavy webpages and turn the main content into clean Markdown without menus, ads, and page clutter.",
    needs: ["Agent tools turned on", "A Firecrawl API key", "Firecrawl assigned to the agent"],
    steps: ["Save a Firecrawl key.", "Turn on firecrawl_scrape.", "Assign Firecrawl in the Roster."],
    example: "Extract the main article from a site that Web Fetch cannot read properly.",
  },
  code_exec: {
    name: "Code Exec",
    purpose: "Run small JavaScript calculations and data transformations quickly without accessing files or the internet.",
    needs: ["Agent tools turned on", "Code Exec assigned to the agent", "No API key"],
    steps: ["Assign Code Exec in the Roster.", "Ask the agent to calculate, transform JSON, or check a small JavaScript expression."],
    example: "Calculate totals from a JSON list or convert data into a different shape.",
  },
  read_file: {
    name: "Read File",
    purpose: "Read text files that belong to the current mission workspace so agents can continue each other's work.",
    needs: ["Agent tools turned on", "Read File assigned to the agent", "An active mission", "A file already present in that mission workspace"],
    steps: ["Assign Read File in the Roster.", "Create or write a mission file first.", "Tell the agent which relative filename to read."],
    example: "Let a Testing agent read code produced by an Engineering agent.",
  },
  write_file: {
    name: "Write File",
    purpose: "Create or update a text file inside the current mission workspace for another task or agent to use.",
    needs: ["Agent tools turned on", "Write File assigned to the agent", "An active mission", "Founder approval when the HITL policy includes write_file"],
    steps: ["Assign Write File in the Roster.", "Ask the agent to save its output under a relative filename.", "Review the approval card if the gatekeeper pauses it."],
    example: "Save generated source code as src/app.ts for a later testing task.",
  },
  http_request: {
    name: "HTTP Request",
    purpose: "Call an external API or webhook with GET, POST, PUT, PATCH, or DELETE.",
    needs: ["Agent tools turned on", "HTTP Request assigned to the agent", "A valid API URL and any required headers", "Founder approval when gated"],
    steps: ["Assign HTTP Request in the Roster.", "Provide the API details without placing secrets in the mission prompt when possible.", "Review the exact request in the approval card."],
    example: "POST approved data to an internal webhook.",
  },
  sandbox_exec: {
    name: "Secure Runtime",
    purpose: "Run Python, Node.js, package installs, builds, data science libraries, and background servers in an isolated Ubuntu computer.",
    needs: ["Agent tools turned on", "An E2B API key", "sandbox_exec turned on", "Secure Runtime assigned to the agent"],
    steps: ["Create and save an E2B key.", "Turn on sandbox_exec.", "Assign Secure Runtime in the Roster."],
    example: "Use Python and pandas for finance analysis or GeoPandas for a GIS task.",
  },
  git_lifecycle: {
    name: "Git Lifecycle",
    purpose: "Clone repositories, create branches, run tests, inspect changes, commit, push, create patches, and open pull requests.",
    needs: ["Agent tools turned on", "An E2B API key", "Git Lifecycle assigned to the agent", "A GitHub token for private repositories, pushes, or pull requests"],
    steps: ["Save the E2B key and turn on Git Lifecycle.", "Optionally save a fine-grained GitHub token.", "Assign Git Lifecycle to Engineering agents."],
    example: "Clone a repository, make a feature branch, run tests, and open a draft pull request.",
  },
  browser_control: {
    name: "Browser Control",
    purpose: "Open interactive websites, click buttons, fill forms, download files, and work with JavaScript-heavy or authenticated portals.",
    needs: ["Agent tools turned on", "Playwright Chromium installed", "At least one allowed browser host", "Browser Control assigned to the agent", "Storage-state JSON only when an existing login is needed"],
    steps: ["Add every required website and CDN host to the allowlist.", "Optionally paste Playwright storage-state JSON.", "Turn on Browser Control and assign it in the Roster."],
    example: "Sign in with saved session state and download a report from an enterprise portal.",
  },
  desktop_control: {
    name: "Desktop Control",
    purpose: "Control a Linux desktop application using screenshots, OCR text positions, mouse clicks, typing, and keyboard shortcuts.",
    needs: ["Agent tools turned on", "An E2B API key", "Desktop Control assigned to the agent", "The required Linux GUI application installed in the sandbox"],
    steps: ["Save the E2B key.", "Turn on Desktop Control.", "Assign it only to agents that need GUI access."],
    example: "Open a Linux desktop application and complete a workflow that has no API or browser version.",
  },
  gateway_send: {
    name: "Gateway Send",
    purpose: "Send an approved message through a connected Slack, SMS, Discord, Telegram, or Home Assistant gateway.",
    needs: ["Agent tools turned on", "A connected and configured gateway", "Gateway Send assigned to the agent", "Founder approval when gateway_send is gated"],
    steps: ["Connect the gateway on the Gateways page.", "Assign Gateway Send in the Roster.", "Keep gateway_send in the approval policy and review every outgoing message."],
    example: "Send a mission-complete message to an approved Slack channel.",
  },
  hitl: {
    name: "Human Approval Gatekeeper",
    purpose: "Pause risky tool calls and let an administrator approve, reject, or edit the exact payload before anything happens.",
    needs: ["The gatekeeper turned on", "A comma-separated list of tools to protect", "An administrator available to resolve approval cards"],
    steps: ["Turn on the gatekeeper.", "List the tools that must pause.", "Choose an approval timeout.", "Resolve requests from the mission approval card."],
    example: "Review and edit an HTTP request before the agent sends it.",
  },
  peer_review: {
    name: "Cross-Division Peer Review",
    purpose: "Have a different specialist check an agent's draft once before delivery and request one revision when needed.",
    needs: ["Peer review turned on", "Working model provider keys", "Enough mission budget for the review and possible revision", "Reviewer divisions listed in priority order"],
    steps: ["Turn on peer review.", "Choose reviewer division priorities.", "Allow enough mission budget for the extra model calls."],
    example: "A Testing agent validates an Engineering deliverable and returns failures for correction.",
  },
  memory_backend: {
    name: "Memory Backend",
    purpose: "Store and retrieve what agents learn across missions. After each mission, key facts, decisions, and patterns are extracted and saved. At the start of each future task, the most relevant memories are injected into the agent's context.",
    needs: ["At least one completed mission (memories are extracted automatically)", "An API key for Mem0 or Zep if using a cloud backend"],
    steps: [
      "Local (default) — no setup needed. Works immediately.",
      "Mem0 Cloud — get an API key at app.mem0.ai → API Keys, then paste it in the Mem0 field below.",
      "Zep — run a Zep server (Docker or Zep Cloud), then enter its URL and optional API key below.",
      "Switch backends any time. Existing local memories are not migrated when you switch.",
    ],
    example: "An agent that previously debugged a Node.js memory leak automatically recalls the solution pattern when a similar task appears in a new mission.",
  },
};

function ToolGuideButton({ guideId }: { guideId: keyof typeof TOOL_GUIDES }) {
  const [open, setOpen] = useState(false);
  const guide = TOOL_GUIDES[guideId];
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <>
      <button className="tool-guide-btn" type="button" onClick={() => setOpen(true)} aria-label={`How to use ${guide.name}`} title={`How to use ${guide.name}`}>?</button>
      {open && (
        <div className="overlay tool-guide-overlay" role="presentation" onClick={() => setOpen(false)}>
          <section className="tool-guide-modal" role="dialog" aria-modal="true" aria-labelledby={`tool-guide-${guideId}`} onClick={(event) => event.stopPropagation()}>
            <header className="tool-guide-header">
              <div><div className="tool-guide-kicker">TOOL GUIDE</div><h3 id={`tool-guide-${guideId}`}>{guide.name}</h3></div>
              <button className="icon-btn" type="button" onClick={() => setOpen(false)} aria-label="Close guide"><X size={16} /></button>
            </header>
            <div className="tool-guide-body">
              <section><h4>What it is used for</h4><p>{guide.purpose}</p></section>
              <section><h4>What you need</h4><ul>{guide.needs.map((item) => <li key={item}>{item}</li>)}</ul></section>
              <section><h4>How to start</h4><ol>{guide.steps.map((item) => <li key={item}>{item}</li>)}</ol></section>
              <section className="tool-guide-example"><h4>Simple example</h4><p>{guide.example}</p></section>
            </div>
            <footer className="tool-guide-footer"><button className="btn btn-primary sm" type="button" onClick={() => setOpen(false)}>Got it</button></footer>
          </section>
        </div>
      )}
    </>
  );
}

const BUILT_IN_GUIDES = ["code_exec", "read_file", "write_file", "http_request", "gateway_send"] as const;

function BuiltInToolGuides() {
  return (
    <div className="built-in-tool-guides">
      <div className="tool-guide-section-title">Built-in agent tools</div>
      {BUILT_IN_GUIDES.map((guideId) => {
        const guide = TOOL_GUIDES[guideId];
        return (
          <div className="tool-card tool-card-compact" key={guideId}>
            <div className="tool-card-head">
              <Wrench className="tool-icon-svg" size={18} />
              <div><div className="tool-name">{guideId}</div><div className="tool-desc">{guide.purpose}</div></div>
              <ToolGuideButton guideId={guideId} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Tools({ settings, patch }: { settings: Settings; patch: (p: Partial<Settings>) => void }) {
  const [braveKey, setBraveKey] = useState("");
  const [braveHasKey, setBraveHasKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadKeyStatus = () =>
    api.toolKeysSet().then((s) => setBraveHasKey(s["brave-search"] ?? false)).catch(() => {});
  useEffect(() => { loadKeyStatus(); }, []);

  const saveBraveKey = async () => {
    if (!braveKey.trim()) return;
    setBusy(true);
    try {
      await api.setToolKey("brave-search", braveKey.trim());
      setBraveKey("");
      setRevealedKey(null);
      setBraveHasKey(true);
      notifSuccess("Brave Search key saved");
    } finally {
      setBusy(false);
    }
  };

  const deleteBraveKey = async () => {
    if (!confirm("Remove the saved Brave Search API key?")) return;
    setBusy(true);
    try {
      await api.deleteToolKey("brave-search");
      setBraveHasKey(false);
      setRevealedKey(null);
      notifInfo("Brave Search key removed");
    } finally {
      setBusy(false);
    }
  };

  const toggleReveal = async () => {
    if (revealedKey !== null) { setRevealedKey(null); return; }
    setRevealing(true);
    try {
      const { key } = await api.revealToolKey("brave-search");
      setRevealedKey(key ?? "");
    } finally {
      setRevealing(false);
    }
  };

  return (
    <div className="setting-grid">

      {/* ── Master toggle ── */}
      <div className="tool-toggle-row">
        <div className="tool-toggle-info">
          <div className="tool-toggle-label">Enable agent tools</div>
          <div className="tool-toggle-sub">
            Give agents real-time capabilities: search the web, fetch URLs. Tools are invoked
            automatically when agents need live information.
          </div>
        </div>
        <button
          className={`toggle-btn ${settings.toolsEnabled ? "on" : ""}`}
          onClick={() => patch({ toolsEnabled: !settings.toolsEnabled })}
        >
          <span className="toggle-knob" />
        </button>
      </div>

      {/* ── web_search ── */}
      <div className={`tool-card ${!settings.toolsEnabled ? "tool-card-disabled" : ""}`}>
        <div className="tool-card-head">
          <span className="tool-icon">🔍</span>
          <div>
            <div className="tool-name">web_search</div>
            <div className="tool-desc">Search the web via Brave Search API. Returns titles, URLs, and descriptions for the top 5 results.</div>
          </div>
          <ToolGuideButton guideId="web_search" />
          <button
            className={`toggle-btn sm ${settings.webSearchEnabled ? "on" : ""}`}
            disabled={!settings.toolsEnabled}
            onClick={() => patch({ webSearchEnabled: !settings.webSearchEnabled })}
          >
            <span className="toggle-knob" />
          </button>
        </div>

        <label className="field" style={{ marginTop: 12 }}>
          <span>Brave Search API key</span>
          <div className="key-input-wrap">
            <input
              className="text-in"
              type={braveKey ? "password" : "text"}
              value={braveKey || (revealedKey !== null ? revealedKey : "")}
              readOnly={revealedKey !== null && !braveKey}
              onChange={(e) => { if (revealedKey === null) setBraveKey(e.target.value); }}
              placeholder={revealedKey === null ? (braveHasKey ? "••••••••••••••••" : "BSA…") : ""}
              disabled={!settings.toolsEnabled || !settings.webSearchEnabled}
            />
            {braveHasKey && !braveKey && (
              <div className="key-badges">
                <span className="key-set-badge"><Check size={11} /> saved</span>
                <button
                  className="key-eye-btn"
                  onClick={toggleReveal}
                  disabled={revealing}
                  title={revealedKey !== null ? "Hide key" : "Reveal key"}
                  type="button"
                >
                  {revealing ? <Loader2 size={12} className="spin" /> : revealedKey !== null ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
              </div>
            )}
          </div>
          {braveHasKey && !braveKey && revealedKey === null && (
            <span className="key-hint">Leave blank to keep the current key.</span>
          )}
        </label>
        <div className="prov-actions">
          <button className="btn btn-primary sm" disabled={busy || !braveKey.trim()} onClick={saveBraveKey}>Save key</button>
          {braveHasKey && (
            <button className="btn btn-danger sm" disabled={busy} onClick={deleteBraveKey}>
              <Trash2 size={12} /> Delete key
            </button>
          )}
        </div>
        <p className="key-hint" style={{ marginTop: 6 }}>
          Get a free key at <strong>brave.com/search/api</strong> (2,000 queries/month free tier).
        </p>
      </div>

      {/* ── web_fetch ── */}
      <div className={`tool-card ${!settings.toolsEnabled ? "tool-card-disabled" : ""}`}>
        <div className="tool-card-head">
          <span className="tool-icon">🌐</span>
          <div>
            <div className="tool-name">web_fetch</div>
            <div className="tool-desc">Fetch and read any URL. Strips HTML tags and returns up to 8,000 chars of readable text. No API key required.</div>
          </div>
          <ToolGuideButton guideId="web_fetch" />
          <button
            className={`toggle-btn sm ${settings.webFetchEnabled ? "on" : ""}`}
            disabled={!settings.toolsEnabled}
            onClick={() => patch({ webFetchEnabled: !settings.webFetchEnabled })}
          >
            <span className="toggle-knob" />
          </button>
        </div>
      </div>

      {/* ── firecrawl_scrape ── */}
      <FirecrawlCard settings={settings} patch={patch} />

      <BuiltInToolGuides />

      <AdvancedExecutionCards settings={settings} patch={patch} />
      <ReliabilityControls settings={settings} patch={patch} />
      <MemoryBackendCard settings={settings} patch={patch} />

    </div>
  );
}

function ReliabilityControls({ settings, patch }: { settings: Settings; patch: (p: Partial<Settings>) => void }) {
  const [tools, setTools] = useState(settings.hitlTools ?? "write_file,http_request,git_lifecycle,browser_control,desktop_control,gateway_send");
  const [divisions, setDivisions] = useState(settings.peerReviewDivisions ?? "testing,security,finance");
  useEffect(() => setTools(settings.hitlTools ?? ""), [settings.hitlTools]);
  useEffect(() => setDivisions(settings.peerReviewDivisions ?? ""), [settings.peerReviewDivisions]);
  const toolsEnabled = settings.toolsEnabled;
  return (
    <>
      <div className={`tool-card ${!toolsEnabled ? "tool-card-disabled" : ""}`}>
        <div className="tool-card-head">
          <span className="tool-icon" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>HITL</span>
          <div>
            <div className="tool-name">Human approval gatekeeper</div>
            <div className="tool-desc">Pause high-impact tool calls, show the exact JSON payload, and wait for approve, reject, or rewrite before execution.</div>
          </div>
          <ToolGuideButton guideId="hitl" />
          <button className={`toggle-btn sm ${settings.hitlEnabled ? "on" : ""}`} disabled={!toolsEnabled} onClick={() => patch({ hitlEnabled: !settings.hitlEnabled })}>
            <span className="toggle-knob" />
          </button>
        </div>
        <label className="field" style={{ marginTop: 12 }}>
          <span>Tools requiring approval</span>
          <input className="text-in" value={tools} disabled={!toolsEnabled} onChange={(event) => setTools(event.target.value)} onBlur={() => patch({ hitlTools: tools })} />
          <span className="key-hint">Comma-separated tool names. Approval is consumed once for the exact task and payload.</span>
        </label>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Approval timeout (minutes)</span>
          <input className="text-in" type="number" min={1} max={1440} value={settings.hitlTimeoutMinutes ?? 30} disabled={!toolsEnabled} onChange={(event) => patch({ hitlTimeoutMinutes: Number(event.target.value) })} />
        </label>
      </div>
      <div className={`tool-card ${!toolsEnabled ? "tool-card-disabled" : ""}`}>
        <div className="tool-card-head">
          <span className="tool-icon" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>QA</span>
          <div>
            <div className="tool-name">Cross-division peer review</div>
            <div className="tool-desc">Route each draft through one independent reviewer. Failed reviews receive one budget-checked revision pass before delivery.</div>
          </div>
          <ToolGuideButton guideId="peer_review" />
          <button className={`toggle-btn sm ${settings.peerReviewEnabled ? "on" : ""}`} disabled={!toolsEnabled} onClick={() => patch({ peerReviewEnabled: !settings.peerReviewEnabled })}>
            <span className="toggle-knob" />
          </button>
        </div>
        <label className="field" style={{ marginTop: 12 }}>
          <span>Reviewer division priority</span>
          <input className="text-in" value={divisions} disabled={!toolsEnabled} onChange={(event) => setDivisions(event.target.value)} onBlur={() => patch({ peerReviewDivisions: divisions })} />
          <span className="key-hint">Testing is preferred for Engineering output; configured divisions are used in order, then any different division.</span>
        </label>
      </div>
    </>
  );
}

function AdvancedExecutionCards({ settings, patch }: { settings: Settings; patch: (p: Partial<Settings>) => void }) {
  const [browserHosts, setBrowserHosts] = useState(settings.browserAllowedHosts ?? "");
  useEffect(() => setBrowserHosts(settings.browserAllowedHosts ?? ""), [settings.browserAllowedHosts]);

  return (
    <>
      <SecretToolCard
        icon="VM"
        name="sandbox_exec"
        description="Run Python, Node.js, package installs, build tools, and background servers in an isolated E2B Ubuntu micro-VM. Mission sandboxes expire after 15 minutes."
        keyName="e2b"
        keyLabel="E2B API key"
        placeholder="e2b_..."
        enabled={settings.sandboxExecEnabled ?? false}
        toolsEnabled={settings.toolsEnabled}
        onToggle={() => patch({ sandboxExecEnabled: !(settings.sandboxExecEnabled ?? false) })}
        hint="Create a key at e2b.dev/dashboard. Required for sandbox_exec and git_lifecycle."
      />
      <SecretToolCard
        icon="GIT"
        name="git_lifecycle"
        description="Structured Git operations in the mission sandbox: clone, branch, test, diff, commit, push, generate patches, and open GitHub pull requests."
        keyName="github-token"
        keyLabel="GitHub token (optional)"
        placeholder="github_pat_..."
        enabled={settings.gitLifecycleEnabled ?? false}
        toolsEnabled={settings.toolsEnabled}
        onToggle={() => patch({ gitLifecycleEnabled: !(settings.gitLifecycleEnabled ?? false) })}
        hint="Public local Git operations only need E2B. A fine-grained GitHub token is required for private clones, pushes, and pull requests."
      />
      <SecretToolCard
        icon="WEB"
        name="browser_control"
        description="Mission-scoped Playwright Chromium for authenticated portals and JavaScript-heavy apps: observe, click, fill, download, and capture screenshots."
        keyName="browser-storage-state"
        keyLabel="Playwright storage state JSON (optional)"
        placeholder='{"cookies":[],"origins":[]}'
        enabled={settings.browserControlEnabled ?? false}
        toolsEnabled={settings.toolsEnabled}
        onToggle={() => patch({ browserControlEnabled: !(settings.browserControlEnabled ?? false) })}
        hint="Storage state is held server-side and seeds authenticated sessions. Mission cookies are persisted separately."
        extra={
          <label className="field" style={{ marginTop: 12 }}>
            <span>Allowed browser hosts</span>
            <input
              className="text-in"
              value={browserHosts}
              onChange={(event) => setBrowserHosts(event.target.value)}
              onBlur={() => patch({ browserAllowedHosts: browserHosts })}
              placeholder="portal.example.com, login.example.com, cdn.example.com"
              disabled={!settings.toolsEnabled}
            />
            <span className="key-hint">Comma-separated. Subdomains are included; all other navigation is blocked.</span>
          </label>
        }
      />
      <ToggleToolCard
        icon="OS"
        name="desktop_control"
        description="Experimental screenshot/OCR desktop loop inside E2B. Launch Linux GUI apps and control them with isolated mouse and keyboard actions; never touches the host desktop."
        enabled={settings.desktopControlEnabled ?? false}
        toolsEnabled={settings.toolsEnabled}
        onToggle={() => patch({ desktopControlEnabled: !(settings.desktopControlEnabled ?? false) })}
        hint="Requires the E2B key above. The first run installs Xvfb, Openbox, xdotool, scrot, and Tesseract in the mission sandbox."
      />
    </>
  );
}

function ToggleToolCard({ icon, name, description, enabled, toolsEnabled, onToggle, hint }: {
  icon: string;
  name: string;
  description: string;
  enabled: boolean;
  toolsEnabled: boolean;
  onToggle: () => void;
  hint: string;
}) {
  return (
    <div className={`tool-card ${!toolsEnabled ? "tool-card-disabled" : ""}`}>
      <div className="tool-card-head">
        <span className="tool-icon" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{icon}</span>
        <div><div className="tool-name">{name}</div><div className="tool-desc">{description}</div></div>
        <ToolGuideButton guideId={name as keyof typeof TOOL_GUIDES} />
        <button className={`toggle-btn sm ${enabled ? "on" : ""}`} disabled={!toolsEnabled} onClick={onToggle}>
          <span className="toggle-knob" />
        </button>
      </div>
      <p className="key-hint" style={{ marginTop: 8 }}>{hint}</p>
    </div>
  );
}

// ── Memory backend card ───────────────────────────────────────────────────────

function MemoryBackendCard({ settings, patch }: { settings: Settings; patch: (p: Partial<Settings>) => void }) {
  const toolsEnabled = settings.toolsEnabled;
  const backend = settings.memoryBackend ?? "local";
  const [mem0Key, setMem0Key] = useState("");
  const [zepUrl, setZepUrl] = useState(settings.zepApiUrl ?? "");
  const [zepKey, setZepKey] = useState("");
  const [zepCol, setZepCol] = useState(settings.zepCollection ?? "founder");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const p: Partial<Settings> = { memoryBackend: backend, zepApiUrl: zepUrl || undefined, zepCollection: zepCol || "founder" };
      if (mem0Key.trim()) p.mem0ApiKey = mem0Key.trim();
      if (zepKey.trim()) p.zepApiKey = zepKey.trim();
      await patch(p);
      setMem0Key(""); setZepKey("");
    } finally { setSaving(false); }
  };

  return (
    <div className={`tool-card ${!toolsEnabled ? "tool-card-disabled" : ""}`}>
      <div className="tool-card-head">
        <span className="tool-icon" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>MEM</span>
        <div>
          <div className="tool-name">Memory Backend</div>
          <div className="tool-desc">Where agent memories are stored and retrieved. Local uses the built-in lexical store (no external service needed). Mem0 and Zep provide semantic cloud memory.</div>
        </div>
        <ToolGuideButton guideId="memory_backend" />
      </div>

      <label className="field" style={{ marginTop: 12 }}>
        <span>Backend</span>
        <select className="select" value={backend} onChange={(e) => patch({ memoryBackend: e.target.value as Settings["memoryBackend"] })}>
          <option value="local">Local (built-in lexical retrieval)</option>
          <option value="mem0">Mem0 Cloud</option>
          <option value="zep">Zep (self-hosted or cloud)</option>
        </select>
      </label>

      {backend === "mem0" && (
        <label className="field" style={{ marginTop: 10 }}>
          <span>Mem0 API key {settings.mem0ApiKey ? "✓ saved" : "(not set)"}</span>
          <div className="key-input-wrap">
            <input className="text-in" type="password" placeholder="m0-…" value={mem0Key} onChange={(e) => setMem0Key(e.target.value)} />
            <button className="btn btn-ghost sm" disabled={saving || !mem0Key.trim()} onClick={save}>Save</button>
          </div>
          <span className="key-hint">Get your key at app.mem0.ai → API Keys. Memories are stored in Mem0 and retrieved semantically.</span>
        </label>
      )}

      {backend === "zep" && (
        <>
          <label className="field" style={{ marginTop: 10 }}>
            <span>Zep server URL</span>
            <input className="text-in" placeholder="http://localhost:8000" value={zepUrl} onChange={(e) => setZepUrl(e.target.value)} onBlur={save} />
            <span className="key-hint">Self-hosted: your Docker host. Zep Cloud: https://cloud.getzep.com</span>
          </label>
          <label className="field" style={{ marginTop: 10 }}>
            <span>Zep API key {settings.zepApiKey ? "✓ saved" : "(leave blank for self-hosted with no auth)"}</span>
            <div className="key-input-wrap">
              <input className="text-in" type="password" placeholder="optional" value={zepKey} onChange={(e) => setZepKey(e.target.value)} />
              <button className="btn btn-ghost sm" disabled={saving} onClick={save}>Save</button>
            </div>
          </label>
          <label className="field" style={{ marginTop: 10 }}>
            <span>Collection name</span>
            <input className="text-in" placeholder="founder" value={zepCol} onChange={(e) => setZepCol(e.target.value)} onBlur={save} />
          </label>
        </>
      )}

      <div className="tool-card-head" style={{ marginTop: 16, borderTop: "1px solid var(--line-soft)", paddingTop: 14 }}>
        <div>
          <div className="tool-name">GraphRAG</div>
          <div className="tool-desc">After each mission, extract named entities (people, companies, technologies, concepts) and relationships from deliverables into a knowledge graph. The graph is injected into agent prompts as contextual priming for future missions.</div>
        </div>
        <button className={`toggle-btn sm ${settings.graphRagEnabled ? "on" : ""}`} onClick={() => patch({ graphRagEnabled: !settings.graphRagEnabled })}>
          <span className="toggle-knob" />
        </button>
      </div>
      <p className="key-hint" style={{ marginTop: 8 }}>When enabled, each completed artifact triggers an additional LLM pass to extract entities. View the graph in Memory → Knowledge Graph.</p>
    </div>
  );
}

function SecretToolCard({
  icon, name, description, keyName, keyLabel, placeholder, enabled, toolsEnabled, onToggle, hint, extra,
}: {
  icon: string;
  name: string;
  description: string;
  keyName: string;
  keyLabel: string;
  placeholder: string;
  enabled: boolean;
  toolsEnabled: boolean;
  onToggle: () => void;
  hint: string;
  extra?: any;
}) {
  const [key, setKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.toolKeysSet().then((keys) => setHasKey(keys[keyName] ?? false)).catch(() => {});
  }, [keyName]);

  const save = async () => {
    if (!key.trim()) return;
    setBusy(true);
    try {
      await api.setToolKey(keyName, key.trim());
      setKey("");
      setHasKey(true);
      notifSuccess(`${keyLabel} saved`);
    } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!confirm(`Remove the saved ${keyLabel}?`)) return;
    setBusy(true);
    try {
      await api.deleteToolKey(keyName);
      setHasKey(false);
      setKey("");
      notifInfo(`${keyLabel} removed`);
    } finally { setBusy(false); }
  };

  return (
    <div className={`tool-card ${!toolsEnabled ? "tool-card-disabled" : ""}`}>
      <div className="tool-card-head">
        <span className="tool-icon" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{icon}</span>
        <div>
          <div className="tool-name">{name}</div>
          <div className="tool-desc">{description}</div>
        </div>
        <ToolGuideButton guideId={name as keyof typeof TOOL_GUIDES} />
        <button className={`toggle-btn sm ${enabled ? "on" : ""}`} disabled={!toolsEnabled} onClick={onToggle}>
          <span className="toggle-knob" />
        </button>
      </div>
      <label className="field" style={{ marginTop: 12 }}>
        <span>{keyLabel}</span>
        <div className="key-input-wrap">
          <input
            className="text-in"
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder={hasKey ? "Saved" : placeholder}
            disabled={!toolsEnabled}
          />
          {hasKey && !key && <div className="key-badges"><span className="key-set-badge"><Check size={11} /> saved</span></div>}
        </div>
      </label>
      <div className="prov-actions">
        <button className="btn btn-primary sm" disabled={busy || !key.trim()} onClick={save}>Save key</button>
        {hasKey && <button className="btn btn-danger sm" disabled={busy} onClick={remove}><Trash2 size={12} /> Delete key</button>}
      </div>
      {extra}
      <p className="key-hint" style={{ marginTop: 6 }}>{hint}</p>
    </div>
  );
}

function FirecrawlCard({ settings, patch }: { settings: Settings; patch: (p: Partial<Settings>) => void }) {
  const [key, setKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [busy, setBusy] = useState(false);

  const enabled = settings.firecrawlEnabled ?? true;

  useEffect(() => {
    api.toolKeysSet().then((s) => setHasKey(s["firecrawl"] ?? false)).catch(() => {});
  }, []);

  const saveKey = async () => {
    if (!key.trim()) return;
    setBusy(true);
    try {
      await api.setToolKey("firecrawl", key.trim());
      setKey(""); setRevealedKey(null); setHasKey(true);
      notifSuccess("Firecrawl key saved");
    } finally { setBusy(false); }
  };

  const deleteKey = async () => {
    if (!confirm("Remove the saved Firecrawl API key?")) return;
    setBusy(true);
    try {
      await api.deleteToolKey("firecrawl");
      setHasKey(false); setRevealedKey(null);
      notifInfo("Firecrawl key removed");
    } finally { setBusy(false); }
  };

  const toggleReveal = async () => {
    if (revealedKey !== null) { setRevealedKey(null); return; }
    setRevealing(true);
    try {
      const { key: raw } = await api.revealToolKey("firecrawl");
      setRevealedKey(raw ?? "");
    } finally { setRevealing(false); }
  };

  return (
    <div className={`tool-card ${!settings.toolsEnabled ? "tool-card-disabled" : ""}`}>
      <div className="tool-card-head">
        <span className="tool-icon">🔥</span>
        <div>
          <div className="tool-name">firecrawl_scrape</div>
          <div className="tool-desc">Scrape any URL with Firecrawl into clean, LLM-ready Markdown. Renders JS-heavy pages and strips nav/ads — far better than web_fetch for articles and docs.</div>
        </div>
        <ToolGuideButton guideId="firecrawl_scrape" />
        <button
          className={`toggle-btn sm ${enabled ? "on" : ""}`}
          disabled={!settings.toolsEnabled}
          onClick={() => patch({ firecrawlEnabled: !enabled })}
        >
          <span className="toggle-knob" />
        </button>
      </div>

      <label className="field" style={{ marginTop: 12 }}>
        <span>Firecrawl API key</span>
        <div className="key-input-wrap">
          <input
            className="text-in"
            type={key ? "password" : "text"}
            value={key || (revealedKey !== null ? revealedKey : "")}
            readOnly={revealedKey !== null && !key}
            onChange={(e) => { if (revealedKey === null) setKey(e.target.value); }}
            placeholder={revealedKey === null ? (hasKey ? "••••••••••••••••" : "fc-…") : ""}
            disabled={!settings.toolsEnabled || !enabled}
          />
          {hasKey && !key && (
            <div className="key-badges">
              <span className="key-set-badge"><Check size={11} /> saved</span>
              <button
                className="key-eye-btn"
                onClick={toggleReveal}
                disabled={revealing}
                title={revealedKey !== null ? "Hide key" : "Reveal key"}
                type="button"
              >
                {revealing ? <Loader2 size={12} className="spin" /> : revealedKey !== null ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>
            </div>
          )}
        </div>
        {hasKey && !key && revealedKey === null && (
          <span className="key-hint">Leave blank to keep the current key.</span>
        )}
      </label>
      <div className="prov-actions">
        <button className="btn btn-primary sm" disabled={busy || !key.trim()} onClick={saveKey}>Save key</button>
        {hasKey && (
          <button className="btn btn-danger sm" disabled={busy} onClick={deleteKey}>
            <Trash2 size={12} /> Delete key
          </button>
        )}
      </div>
      <p className="key-hint" style={{ marginTop: 6 }}>
        Get a key at <strong>firecrawl.dev</strong> (free tier available). Keys start with <code>fc-</code>.
      </p>
    </div>
  );
}

const USER_EMOJIS = ["🦁","🐯","🦊","🐺","🦅","🐉","🦄","🌊","⚡","🔥","🌙","🎯","🧠","🎲","🏆","🌟"];
const USER_COLORS = ["#e8b04b","#b69cff","#5fe3a1","#64c8ff","#ff7a6b","#a8e6cf","#ffd3b6","#ff8b94"];

function Auth() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // First-time setup state
  const [setupName, setSetupName] = useState("Admin");
  const [setupPin, setSetupPin] = useState("");
  const [setupConfirm, setSetupConfirm] = useState("");

  // Add-user modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newConfirm, setNewConfirm] = useState("");
  const [newRole, setNewRole] = useState<"admin" | "member">("member");
  const [newEmoji, setNewEmoji] = useState(USER_EMOJIS[0]);
  const [newColor, setNewColor] = useState(USER_COLORS[0]);

  // Change-PIN modal
  const [editUser, setEditUser] = useState<AuthUser | null>(null);
  const [editCurPin, setEditCurPin] = useState("");
  const [editNewPin, setEditNewPin] = useState("");
  const [editConfirm, setEditConfirm] = useState("");

  // Disable auth
  const [disablePin, setDisablePin] = useState("");

  const flash = (ok: boolean, text: string) => { setMsg({ ok, text }); setTimeout(() => setMsg(null), 4000); };

  const refresh = async () => {
    const [s, u] = await Promise.all([api.authStatus().catch(() => ({ enabled: false })), api.authUsers().catch(() => [] as AuthUser[])]);
    setEnabled(s.enabled);
    setUsers(u);
  };

  useEffect(() => { refresh(); }, []);

  const enableAuth = async () => {
    if (!setupPin || setupPin !== setupConfirm) { flash(false, "PINs don't match."); return; }
    if (setupPin.length < 4) { flash(false, "PIN must be at least 4 characters."); return; }
    setBusy(true);
    try {
      await api.authSetup(setupPin, undefined, setupName || "Admin");
      const freshUsers = await api.authUsers().catch(() => [] as AuthUser[]);
      const admin = freshUsers.find(u => u.role === "admin") ?? freshUsers[0];
      if (admin) {
        const res = await api.authLogin(admin.id, setupPin);
        if (res.token) setAuthToken(res.token);
      }
      setSetupPin(""); setSetupConfirm("");
      flash(true, "Auth enabled. Users can now log in with a PIN.");
      await refresh();
    } catch (e) { flash(false, (e as Error).message); }
    finally { setBusy(false); }
  };

  const disableAuth = async () => {
    if (!disablePin) { flash(false, "Enter your PIN to confirm."); return; }
    setBusy(true);
    try {
      await api.authDisable(disablePin);
      setAuthToken(null); setDisablePin("");
      flash(true, "Auth disabled.");
      await refresh();
    } catch (e) { flash(false, (e as Error).message); }
    finally { setBusy(false); }
  };

  const addUser = async () => {
    if (!newName.trim()) { flash(false, "Name required."); return; }
    if (!newPin || newPin !== newConfirm) { flash(false, "PINs don't match."); return; }
    if (newPin.length < 4) { flash(false, "PIN must be at least 4 characters."); return; }
    setBusy(true);
    try {
      await api.authCreateUser(newName, newPin, newRole, newEmoji, newColor);
      setAddOpen(false); setNewName(""); setNewPin(""); setNewConfirm(""); setNewRole("member");
      setNewEmoji(USER_EMOJIS[users.length % USER_EMOJIS.length]);
      setNewColor(USER_COLORS[users.length % USER_COLORS.length]);
      flash(true, `User "${newName}" created.`);
      await refresh();
    } catch (e) { flash(false, (e as Error).message); }
    finally { setBusy(false); }
  };

  const changePin = async () => {
    if (!editUser) return;
    if (!editNewPin || editNewPin !== editConfirm) { flash(false, "PINs don't match."); return; }
    if (editNewPin.length < 4) { flash(false, "PIN must be at least 4 characters."); return; }
    setBusy(true);
    try {
      await api.authUpdateUser(editUser.id, { currentPin: editCurPin, newPin: editNewPin });
      setEditUser(null); setEditCurPin(""); setEditNewPin(""); setEditConfirm("");
      flash(true, "PIN changed.");
    } catch (e) { flash(false, (e as Error).message); }
    finally { setBusy(false); }
  };

  const deleteUser = async (u: AuthUser) => {
    if (!confirm(`Delete user "${u.name}"? They will lose access immediately.`)) return;
    setBusy(true);
    try {
      await api.authDeleteUser(u.id);
      flash(true, `User "${u.name}" deleted.`);
      await refresh();
    } catch (e) { flash(false, (e as Error).message); }
    finally { setBusy(false); }
  };

  if (enabled === null) return <div className="view-empty"><Loader2 className="spin" /></div>;

  return (
    <div style={{ paddingTop: 24, paddingBottom: 40 }}>
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 32px", marginBottom: 8 }}>
        <div className="cat-label"><ShieldCheck size={13} style={{ display: "inline", marginRight: 5 }} />Authentication</div>
        <span className={`pill-btn ${enabled ? "installed" : ""}`} style={{ cursor: "default", fontSize: 11 }}>
          {enabled ? <><Check size={10} /> Enabled</> : "Disabled"}
        </span>
      </div>
      <p className="muted" style={{ padding: "0 32px", marginBottom: 24 }}>
        {enabled
          ? `${users.length} user${users.length !== 1 ? "s" : ""} registered. The app requires a PIN to access.`
          : "Auth is disabled. Enable it to require a PIN before anyone can use the app."}
      </p>

      {msg && (
        <div className={`alert ${msg.ok ? "alert-info" : "alert-error"}`} style={{ margin: "0 32px 16px" }}>
          {msg.text}
        </div>
      )}

      {/* First-time setup */}
      {!enabled && (
        <div style={{ padding: "0 32px" }}>
          <div style={{ maxWidth: 380, display: "flex", flexDirection: "column", gap: 10, padding: 20, background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Enable auth &amp; create admin account</div>
            <label className="field">
              <span>Your name</span>
              <input className="text-in" value={setupName} onChange={e => setSetupName(e.target.value)} placeholder="Admin" />
            </label>
            <label className="field">
              <span>Set PIN</span>
              <input className="text-in" type="password" placeholder="Min 4 characters" value={setupPin} onChange={e => setSetupPin(e.target.value)} />
            </label>
            <label className="field">
              <span>Confirm PIN</span>
              <input className="text-in" type="password" placeholder="Repeat PIN" value={setupConfirm} onChange={e => setSetupConfirm(e.target.value)} onKeyDown={e => { if (e.key === "Enter") enableAuth(); }} />
            </label>
            <button className="btn btn-primary sm" onClick={enableAuth} disabled={busy || !setupPin || !setupConfirm} style={{ marginTop: 4 }}>
              {busy ? <Loader2 size={13} className="spin" /> : <><Lock size={13} /> Enable Auth</>}
            </button>
          </div>
        </div>
      )}

      {/* User list */}
      {enabled && (
        <div style={{ padding: "0 32px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--paper-dim)" }}>USERS</span>
            <button className="btn btn-ghost sm" onClick={() => setAddOpen(true)}>
              <UserPlus size={13} /> Add user
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 28 }}>
            {users.map(u => (
              <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 10 }}>
                <div style={{ width: 38, height: 38, borderRadius: "50%", fontSize: 20, display: "flex", alignItems: "center", justifyContent: "center", background: `${u.color}22`, border: `2px solid ${u.color}44`, flexShrink: 0 }}>{u.emoji}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                    {u.name}
                    {u.role === "admin" && <span style={{ fontSize: 10, color: u.color, background: `${u.color}22`, padding: "1px 7px", borderRadius: 5, display: "inline-flex", alignItems: "center", gap: 3 }}><Crown size={9} /> admin</span>}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--paper-faint)" }}>{u.role === "admin" ? "Full access" : "Standard access"}</div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button className="btn btn-ghost sm" onClick={() => { setEditUser(u); setEditCurPin(""); setEditNewPin(""); setEditConfirm(""); }}>
                    <Pencil size={12} /> PIN
                  </button>
                  {users.length > 1 && u.role !== "admin" && (
                    <button className="btn btn-ghost sm" style={{ color: "var(--danger)" }} onClick={() => deleteUser(u)} disabled={busy}>
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Disable auth */}
          <div style={{ padding: 16, background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 10, display: "flex", alignItems: "center", gap: 10 }}>
            <input className="text-in" type="password" placeholder="Your PIN to disable auth" value={disablePin} onChange={e => setDisablePin(e.target.value)} style={{ flex: 1 }} />
            <button className="btn btn-ghost sm" style={{ color: "var(--danger)", whiteSpace: "nowrap" }} onClick={disableAuth} disabled={busy || !disablePin}>
              Disable Auth
            </button>
          </div>
        </div>
      )}

      {/* Add user modal */}
      {addOpen && (
        <div className="overlay" onClick={() => setAddOpen(false)}>
          <div className="roster" style={{ width: "min(480px, 100%)" }} onClick={e => e.stopPropagation()}>
            <div className="roster-head">
              <h3>Add user</h3>
              <button className="icon-btn" onClick={() => setAddOpen(false)} title="Close"><X size={16} /></button>
            </div>
            <div className="roster-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className="field"><span>Name</span>
                <input className="text-in" value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Sarah" autoFocus />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label className="field"><span>PIN</span>
                  <input className="text-in" type="password" value={newPin} onChange={e => setNewPin(e.target.value)} placeholder="Min 4 chars" />
                </label>
                <label className="field"><span>Confirm PIN</span>
                  <input className="text-in" type="password" value={newConfirm} onChange={e => setNewConfirm(e.target.value)} placeholder="Repeat PIN" />
                </label>
              </div>
              <label className="field"><span>Role</span>
                <select className="select" value={newRole} onChange={e => setNewRole(e.target.value as "admin" | "member")}>
                  <option value="member">Member — standard access</option>
                  <option value="admin">Admin — full access</option>
                </select>
              </label>
              <div style={{ display: "flex", gap: 10 }}>
                <label className="field" style={{ flex: 1 }}><span>Emoji</span>
                  <select className="select" value={newEmoji} onChange={e => setNewEmoji(e.target.value)}>
                    {USER_EMOJIS.map(em => <option key={em} value={em}>{em}</option>)}
                  </select>
                </label>
                <label className="field" style={{ flex: 1 }}><span>Color</span>
                  <select className="select" value={newColor} onChange={e => setNewColor(e.target.value)}>
                    {USER_COLORS.map(c => <option key={c} value={c} style={{ color: c }}>{c}</option>)}
                  </select>
                </label>
              </div>
              <div style={{ textAlign: "right", marginTop: 4 }}>
                <button className="btn btn-primary sm" onClick={addUser} disabled={busy || !newName || !newPin || !newConfirm}>
                  {busy ? <Loader2 size={13} className="spin" /> : <><Plus size={13} /> Create user</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Change PIN modal */}
      {editUser && (
        <div className="overlay" onClick={() => setEditUser(null)}>
          <div className="roster" style={{ width: "min(400px, 100%)" }} onClick={e => e.stopPropagation()}>
            <div className="roster-head">
              <h3>Change PIN — {editUser.name}</h3>
              <button className="icon-btn" onClick={() => setEditUser(null)} title="Close"><X size={16} /></button>
            </div>
            <div className="roster-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <label className="field"><span>Current PIN</span>
                <input className="text-in" type="password" value={editCurPin} onChange={e => setEditCurPin(e.target.value)} placeholder="Current PIN" autoFocus />
              </label>
              <label className="field"><span>New PIN</span>
                <input className="text-in" type="password" value={editNewPin} onChange={e => setEditNewPin(e.target.value)} placeholder="Min 4 characters" />
              </label>
              <label className="field"><span>Confirm new PIN</span>
                <input className="text-in" type="password" value={editConfirm} onChange={e => setEditConfirm(e.target.value)} placeholder="Repeat PIN" onKeyDown={e => { if (e.key === "Enter") changePin(); }} />
              </label>
              <div style={{ textAlign: "right", marginTop: 4 }}>
                <button className="btn btn-primary sm" onClick={changePin} disabled={busy || !editCurPin || !editNewPin || !editConfirm}>
                  {busy ? <Loader2 size={13} className="spin" /> : "Change PIN"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LocalModelCard({
  model,
  progress,
  onDownload,
  onRemove,
}: {
  model: LocalModel;
  progress?: number;
  onDownload: () => void;
  onRemove: () => void;
}) {
  const isDownloading = progress !== undefined;

  return (
    <div className={`local-card ${model.installed ? "installed" : ""}`}>
      <div className="local-card-top">
        <span className="local-family">{model.family}</span>
        {model.installed && <span className="ready-badge">✓ Ready</span>}
      </div>
      <div className="local-card-name">{model.name}</div>
      <div className="local-card-meta">
        <span className="param-chip">{model.params}</span>
        <span className="size-chip">{model.sizeGb.toFixed(1)} GB</span>
        <span className="ctx-chip">{(model.contextWindow / 1000).toFixed(0)}K ctx</span>
      </div>
      <p className="local-card-desc">{model.description}</p>
      {model.tags.length > 0 && (
        <div className="tag-row">
          {model.tags.map((t) => <span key={t} className="tag">#{t}</span>)}
        </div>
      )}
      <div className="local-card-foot">
        {model.installed ? (
          <button className="btn btn-ghost sm" onClick={onRemove}><Trash2 size={12} /> Remove</button>
        ) : isDownloading ? (
          <div className="progress-wrap">
            <div className="progress-bar"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
            <span className="progress-pct">{progress}%</span>
          </div>
        ) : (
          <button className="btn btn-primary sm" onClick={onDownload}><Download size={12} /> Download</button>
        )}
      </div>
    </div>
  );
}

// ---- About ME tab -----------------------------------------------------------

const formatCount = (value: number) => new Intl.NumberFormat(undefined, {
  notation: value >= 10_000 ? "compact" : "standard",
  maximumFractionDigits: 1,
}).format(value);

function AboutMe() {
  const [info, setInfo] = useState<AboutInfo | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.about()
      .then(setInfo)
      .catch((reason) => setError(reason instanceof Error ? reason.message : "About information is unavailable."));
  }, []);

  if (!info) {
    return (
      <div className="about-me-page">
        {error ? (
          <div className="about-error"><AlertTriangle size={15} /> {error}</div>
        ) : (
          <div className="about-loading"><Loader2 className="spin" size={18} /> Loading project story…</div>
        )}
      </div>
    );
  }

  const contributionTotal = info.github?.contributors.reduce((sum, contributor) => sum + contributor.contributions, 0) ?? 0;

  return (
    <div className="about-me-page">
      <section className="about-creator-card">
        <div className="about-creator-icon" aria-hidden="true"><UserRound size={25} /></div>
        <div className="about-creator-copy">
          <div className="about-eyebrow">Creator of {info.productName}</div>
          <h3>{info.creator.name}</h3>
          <div className="about-role">{info.creator.role}</div>
          <p>{info.summary}</p>
        </div>
        <div className="about-release-mark">
          <span>Current developer release</span>
          <strong>v{info.currentVersion}</strong>
          <small>{info.creator.copyright}</small>
        </div>
      </section>

      <div className="about-separation-note">
        <ShieldCheck size={15} />
        <div>
          <strong>Developer releases are read-only.</strong>
          <span>This history documents application updates from the creator. It never creates, restores, renames, or deletes the user snapshots in Version Control.</span>
        </div>
      </div>

      <section className="about-github-card">
        <div className="about-section-head">
          <div>
            <div className="about-section-title"><Github size={16} /> GitHub contribution</div>
            <p>{info.github?.relationship ?? "Live repository data is temporarily unavailable."}</p>
          </div>
          {info.github && (
            <a className="btn btn-ghost sm about-repo-link" href={info.github.repositoryUrl} target="_blank" rel="noreferrer">
              {info.github.repository} <ExternalLink size={12} />
            </a>
          )}
        </div>

        {info.github ? (
          <>
            <div className="about-stats-grid">
              <div className="about-stat"><Star size={15} /><strong>{formatCount(info.github.stars)}</strong><span>Stars</span></div>
              <div className="about-stat"><GitFork size={15} /><strong>{formatCount(info.github.forks)}</strong><span>Forks</span></div>
              <div className="about-stat"><CircleDot size={15} /><strong>{formatCount(info.github.openIssues)}</strong><span>Open issues</span></div>
              <div className="about-stat"><GitCommitHorizontal size={15} /><strong>{formatCount(contributionTotal)}</strong><span>Contributions</span></div>
            </div>

            <div className="about-contributors">
              <div className="about-contributors-head">
                <span>Top contributors</span>
                <small>Live from GitHub · refreshed periodically</small>
              </div>
              <div className="about-contributor-list">
                {info.github.contributors.map((contributor) => (
                  <a
                    className="about-contributor"
                    href={contributor.profileUrl}
                    target="_blank"
                    rel="noreferrer"
                    key={contributor.login}
                    title={`${contributor.login} · ${contributor.contributions} contributions`}
                  >
                    <img src={contributor.avatarUrl} alt="" />
                    <span>{contributor.login}</span>
                    <small>{formatCount(contributor.contributions)}</small>
                  </a>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="about-error">
            <AlertTriangle size={15} />
            <div>
              <strong>GitHub data could not be loaded.</strong>
              <span>{info.githubError ?? "Check the server connection and try again."}</span>
            </div>
          </div>
        )}
      </section>

      <section className="about-changelog-card">
        <div className="about-section-head">
          <div>
            <div className="about-section-title"><History size={16} /> Creator changelog</div>
            <p>Application releases implemented by {info.creator.name}, newest first.</p>
          </div>
          <span className="about-release-count">{info.releases.length} releases</span>
        </div>

        <div className="about-release-list">
          {info.releases.map((release) => (
            <article className={`about-release ${release.current ? "current" : ""}`} key={release.version}>
              <div className="about-release-line" aria-hidden="true">
                <span />
              </div>
              <div className="about-release-version">
                <strong>v{release.version}</strong>
                {release.current && <span>Current</span>}
              </div>
              <div className="about-release-body">
                <div className="about-release-heading">
                  <h4>{release.title}</h4>
                  <time>{release.releasedAt}</time>
                </div>
                <ul>
                  {release.changes.map((change) => <li key={change}>{change}</li>)}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---- Version Control tab ----------------------------------------------------

function VersionControl({ onChanged }: { onChanged: () => void }) {
  const [versions, setVersions] = useState<AppVersion[]>([]);
  const [deleted, setDeleted] = useState<AppVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [restoreConfirm, setRestoreConfirm] = useState<AppVersion | null>(null);

  // Load both active and trashed versions together so they always stay in sync
  const load = () => {
    setLoading(true);
    Promise.all([api.listVersions(), api.listDeletedVersions()])
      .then(([active, trashed]) => { setVersions(active); setDeleted(trashed); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const filtered = versions.filter(
    (v) => !q || v.label.toLowerCase().includes(q.toLowerCase()),
  );

  // Compute the next auto-tag across both active and deleted so it's always monotonic
  const nextTag = (() => {
    const maxNum = [...versions, ...deleted].reduce((m, v) => {
      const n = parseInt(v.tag?.replace(/^v\./, "") ?? "", 10);
      return isNaN(n) ? m : Math.max(m, n);
    }, -1);
    return `v.${maxNum + 1}`;
  })();

  const handleCreate = async () => {
    setBusy(true);
    try {
      const created = await api.createVersion(label.trim(), description.trim() || undefined);
      localStorage.setItem("founder.active-version-id", created.id);
      setLabel("");
      setDescription("");
      setFormOpen(false);
      notifSuccess("Version saved", `${created.tag} — ${created.label}`);
      await load();
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (v: AppVersion) => {
    setBusy(true);
    try {
      await api.restoreVersion(v.id);
      localStorage.setItem("founder.active-version-id", v.id);
      setRestoreConfirm(null);
      notifSuccess("Version restored", `${v.tag} — ${v.label}`);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (v: AppVersion) => {
    await api.deleteVersion(v.id);
    notifInfo("Moved to trash", `${v.tag} — ${v.label}`);
    await load();
    onChanged();
  };

  return (
    // Use an explicit column container — prov-list is a CSS grid (multi-column) which would
    // tile cards side-by-side. We need everything stacked in a single column.
    <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "24px 32px 40px" }}>

      {/* ── Action card ─────────────────────────────────────────────────── */}
      <div className="prov-card">
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <GitBranch size={14} style={{ color: "var(--accent)", flexShrink: 0 }} />
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--paper)" }}>App Snapshots</span>
              {versions.length > 0 && (
                <span style={{
                  fontSize: 10, fontWeight: 700, padding: "2px 7px",
                  background: "var(--ink-700)", border: "1px solid var(--line-soft)",
                  borderRadius: 20, color: "var(--paper-faint)", letterSpacing: "0.02em",
                }}>
                  {versions.length}
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--paper-faint)", lineHeight: 1.65 }}>
              Save the current state of your whole workspace — settings, agents, skills, memories, gateways — as a named version.
              Restore any snapshot to roll back your configuration instantly.
            </p>
          </div>
          {!formOpen && (
            <button
              className="btn btn-primary sm"
              onClick={() => setFormOpen(true)}
              style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 6 }}
            >
              <Save size={13} /> Save Version
            </button>
          )}
        </div>

        {/* ── Inline create form ───────────────────────────────────────── */}
        {formOpen && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--line-soft)" }}>
            {/* Tag preview */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <span style={{ fontSize: 11, color: "var(--paper-faint)" }}>Next version tag:</span>
              <span style={{
                fontSize: 11, fontWeight: 700, letterSpacing: "0.04em",
                padding: "2px 9px", borderRadius: 20,
                background: "color-mix(in srgb, var(--gold) 14%, transparent)",
                border: "1px solid color-mix(in srgb, var(--gold) 30%, transparent)",
                color: "var(--gold)",
              }}>
                {nextTag}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label className="field" style={{ margin: 0 }}>
                <span>Version name <span style={{ fontWeight: 400, color: "var(--paper-faint)" }}>(optional)</span></span>
                <input
                  className="text-in"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={nextTag}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Escape") { setFormOpen(false); setLabel(""); setDescription(""); }
                  }}
                />
              </label>
              <label className="field" style={{ margin: 0 }}>
                <span>Description <span style={{ fontWeight: 400, color: "var(--paper-faint)" }}>(optional)</span></span>
                <input
                  className="text-in"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What changed in this version?"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") { setFormOpen(false); setLabel(""); setDescription(""); }
                  }}
                />
              </label>
            </div>

            <div style={{ display: "flex", gap: 7, marginTop: 12 }}>
              <button className="btn btn-primary sm" onClick={handleCreate} disabled={busy}
                style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {busy ? <Loader2 size={13} className="spin" /> : <><Save size={13} /> Save {nextTag}</>}
              </button>
              <button
                className="btn btn-ghost sm"
                onClick={() => { setFormOpen(false); setLabel(""); setDescription(""); }}
                disabled={busy}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Search ─────────────────────────────────────────────────────── */}
      {versions.length > 4 && (
        <div style={{ position: "relative" }}>
          <Search size={13} style={{
            position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)",
            color: "var(--paper-faint)", pointerEvents: "none",
          }} />
          <input
            className="text-in"
            placeholder="Search versions…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ paddingLeft: 34 }}
          />
        </div>
      )}

      {/* ── Version list ───────────────────────────────────────────────── */}
      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: "32px 0" }}>
          <Loader2 className="spin" size={18} />
        </div>
      ) : filtered.length === 0 ? (
        <div style={{
          textAlign: "center", padding: "48px 24px",
          color: "var(--paper-faint)", fontSize: 12, lineHeight: 1.7,
          background: "var(--ink-800)", border: "1px solid var(--line-soft)",
          borderRadius: "var(--r-md)",
        }}>
          {versions.length === 0 ? (
            <>
              <GitBranch size={28} style={{ opacity: 0.25, display: "block", margin: "0 auto 12px" }} />
              No snapshots yet.<br />
              Click <strong style={{ color: "var(--paper-dim)" }}>Save Version</strong> above — the first one gets the tag <code>{nextTag}</code>.
            </>
          ) : (
            "No versions match your search."
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map((v) => (
            <VersionCard
              key={v.id}
              version={v}
              onRestore={() => setRestoreConfirm(v)}
              onDelete={() => handleDelete(v)}
              onRename={async (newLabel) => {
                await api.renameVersion(v.id, newLabel);
                await load();
              }}
            />
          ))}
        </div>
      )}

      {/* ── Restore confirmation modal ──────────────────────────────────── */}
      {restoreConfirm && (
        <div className="overlay" onClick={() => !busy && setRestoreConfirm(null)}>
          <div className="roster" style={{ width: "min(480px, 100%)" }} onClick={(e) => e.stopPropagation()}>
            <div className="roster-head">
              <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <RotateCcw size={16} /> Restore version
              </h3>
              <button className="icon-btn" onClick={() => setRestoreConfirm(null)} disabled={busy} title="Close">
                <X size={16} />
              </button>
            </div>
            <div className="roster-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "10px 12px", background: "var(--ink-700)",
                border: "1px solid var(--line-soft)", borderRadius: 8,
              }}>
                <span style={{
                  fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20,
                  background: "color-mix(in srgb, var(--gold) 14%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--gold) 30%, transparent)",
                  color: "var(--gold)", flexShrink: 0,
                }}>
                  {restoreConfirm.tag}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--paper)" }}>{restoreConfirm.label}</div>
                  {restoreConfirm.description && (
                    <div style={{ fontSize: 11, color: "var(--paper-faint)", marginTop: 2 }}>{restoreConfirm.description}</div>
                  )}
                </div>
              </div>
              <p style={{ fontSize: 13, color: "var(--paper-dim)", margin: 0, lineHeight: 1.6 }}>
                This replaces your current settings, agent config, skills, and memories with this snapshot.
              </p>
              <div style={{
                display: "flex", gap: 9, padding: "10px 13px",
                background: "color-mix(in srgb, var(--danger) 10%, transparent)",
                border: "1px solid color-mix(in srgb, var(--danger) 35%, transparent)",
                borderRadius: 8,
              }}>
                <AlertTriangle size={14} style={{ color: "var(--danger)", flexShrink: 0, marginTop: 1 }} />
                <span style={{ fontSize: 12, color: "var(--paper-dim)", lineHeight: 1.5 }}>
                  Unsaved changes will be overwritten. Consider saving a new version first.
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="btn btn-ghost sm" onClick={() => setRestoreConfirm(null)} disabled={busy}>
                  Cancel
                </button>
                <button
                  className="btn btn-primary sm"
                  onClick={() => handleRestore(restoreConfirm)}
                  disabled={busy}
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  {busy ? <Loader2 size={13} className="spin" /> : <><RotateCcw size={13} /> Yes, restore</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Recycle bin ────────────────────────────────────────────────── */}
      <TrashCard
        deleted={deleted}
        loading={loading}
        onUntrash={async (v) => {
          await api.untrashVersion(v.id);
          notifSuccess("Version restored", `${v.tag ?? ""} — ${v.label} is back in your snapshots.`);
          load();
          onChanged();
        }}
        onPermanentDelete={async (v) => {
          if (!confirm(`Permanently delete ${v.tag ?? ""} "${v.label}"? This cannot be undone.`)) return;
          await api.permanentlyDeleteVersion(v.id);
          notifInfo("Permanently deleted", `${v.tag ?? ""} — ${v.label}`);
          load();
        }}
      />
    </div>
  );
}

function VersionCard({
  version,
  onRestore,
  onDelete,
  onRename,
}: {
  version: AppVersion;
  onRestore: () => void;
  onDelete: () => void;
  onRename: (label: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(version.label);
  const [saving, setSaving] = useState(false);

  const commitRename = async () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === version.label) { setEditing(false); return; }
    setSaving(true);
    try {
      await onRename(trimmed);
    } finally {
      setSaving(false);
      setEditing(false);
    }
  };

  const d = new Date(version.createdAt);
  const dateStr = d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const timeStr = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="prov-card">
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>

        {/* ── Tag badge ─────────────────────────────────────────────── */}
        <div style={{
          fontSize: 11, fontWeight: 700, letterSpacing: "0.04em",
          padding: "3px 10px", borderRadius: 20, flexShrink: 0, alignSelf: "flex-start",
          background: "color-mix(in srgb, var(--gold) 14%, transparent)",
          border: "1px solid color-mix(in srgb, var(--gold) 28%, transparent)",
          color: "var(--gold)",
          marginTop: 2,
        }}>
          {version.tag ?? "v.?"}
        </div>

        {/* ── Name + description ────────────────────────────────────── */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {editing ? (
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                className="text-in"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") { setEditing(false); setDraft(version.label); }
                }}
                autoFocus
                style={{ maxWidth: 280 }}
              />
              <button className="btn btn-primary sm" onClick={commitRename} disabled={saving}>
                {saving ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
              </button>
              <button className="btn btn-ghost sm" onClick={() => { setEditing(false); setDraft(version.label); }} disabled={saving}>
                <X size={12} />
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--paper)" }}>{version.label}</span>
              <button
                className="icon-btn"
                onClick={() => { setDraft(version.label); setEditing(true); }}
                title="Rename"
                style={{ opacity: 0.45 }}
              >
                <Pencil size={11} />
              </button>
            </div>
          )}
          {version.description && (
            <p style={{ margin: "4px 0 0", fontSize: 11.5, color: "var(--paper-faint)", lineHeight: 1.5 }}>
              {version.description}
            </p>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 5, color: "var(--paper-faint)", fontSize: 11 }}>
            <Clock size={10} />
            <span>{dateStr} at {timeStr}</span>
          </div>
        </div>

        {/* ── Actions ───────────────────────────────────────────────── */}
        <div style={{ display: "flex", gap: 7, flexShrink: 0, alignSelf: "center" }}>
          <button className="btn btn-ghost sm" onClick={onRestore} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <RotateCcw size={12} /> Restore
          </button>
          <button className="btn btn-danger sm" onClick={onDelete} title="Move to trash" style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Snapshot health audit ---------------------------------------------------

function auditSnapshot(snapshot: Record<string, unknown>): string[] {
  const issues: string[] = [];
  const snap = snapshot as any;
  if (!snap.settings) {
    issues.push("Settings block is missing — restore will not update model or tool config.");
  } else {
    if (!snap.settings.plannerModel) issues.push("Planner model is not set.");
    if (!snap.settings.defaultModel) issues.push("Default agent model is not set.");
  }
  if (!snap.skills) issues.push("Skills block is absent — agent skill assignments will not be restored.");
  if (!snap.gateways) issues.push("Gateway config is absent — gateway connections will not be restored.");
  return issues;
}

// ---- Trash / Recycle Bin (pure presentational — state lives in VersionControl) -----

function TrashCard({
  deleted,
  loading,
  onUntrash,
  onPermanentDelete,
}: {
  deleted: AppVersion[];
  loading: boolean;
  onUntrash: (v: AppVersion) => Promise<void>;
  onPermanentDelete: (v: AppVersion) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleUntrash = async (v: AppVersion) => {
    setBusyId(v.id);
    try { await onUntrash(v); } finally { setBusyId(null); }
  };

  const handlePermanentDelete = async (v: AppVersion) => {
    setBusyId(v.id);
    try { await onPermanentDelete(v); } finally { setBusyId(null); }
  };

  return (
    <div className="prov-card">
      {/* ── Header ─────────────────────────────────────────────────── */}
      <button
        onClick={() => setOpen((o) => !o)}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: 10,
          background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left",
        }}
      >
        <Trash2 size={14} style={{ color: "var(--paper-faint)", flexShrink: 0 }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--paper-faint)", flex: 1 }}>
          Recycle Bin
        </span>
        {deleted.length > 0 && (
          <span style={{
            fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 20,
            background: "var(--ink-700)", border: "1px solid var(--line-soft)",
            color: "var(--paper-faint)",
          }}>
            {deleted.length}
          </span>
        )}
        <ChevronDown
          size={13}
          style={{
            color: "var(--paper-faint)", flexShrink: 0,
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.15s",
          }}
        />
      </button>

      {open && (
        <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 9 }}>
          {loading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "20px 0" }}>
              <Loader2 className="spin" size={16} />
            </div>
          ) : deleted.length === 0 ? (
            <p style={{ margin: 0, fontSize: 12, color: "var(--paper-faint)", lineHeight: 1.6, textAlign: "center", padding: "12px 0" }}>
              The recycle bin is empty.
            </p>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: 11.5, color: "var(--paper-faint)", lineHeight: 1.6 }}>
                Deleted snapshots live here until you restore or permanently erase them.
              </p>
              {deleted.map((v) => {
                const issues = auditSnapshot(v.snapshot);
                const isBusy = busyId === v.id;
                const deletedDate = v.deletedAt
                  ? new Date(v.deletedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
                  : "unknown";

                return (
                  <div
                    key={v.id}
                    style={{
                      background: "var(--ink-700)", border: "1px solid var(--line-soft)",
                      borderRadius: 8, padding: "12px 14px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                      {/* Tag badge — dimmed for deleted */}
                      <span style={{
                        fontSize: 10, fontWeight: 700, letterSpacing: "0.04em",
                        padding: "2px 8px", borderRadius: 20, flexShrink: 0, alignSelf: "flex-start", marginTop: 2,
                        background: "var(--ink-600)", border: "1px solid var(--line-soft)",
                        color: "var(--paper-faint)",
                      }}>
                        {v.tag ?? "v.?"}
                      </span>

                      {/* Info */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--paper-dim)" }}>{v.label}</span>
                        {v.description && (
                          <p style={{ margin: "3px 0 0", fontSize: 11, color: "var(--paper-faint)", lineHeight: 1.5 }}>
                            {v.description}
                          </p>
                        )}
                        <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 4, fontSize: 10, color: "var(--paper-faint)" }}>
                          <Trash2 size={9} />
                          <span>Deleted {deletedDate}</span>
                        </div>

                        {/* Health warnings */}
                        {issues.length > 0 && (
                          <div style={{
                            marginTop: 8, padding: "8px 10px",
                            background: "color-mix(in srgb, var(--rose) 8%, transparent)",
                            border: "1px solid color-mix(in srgb, var(--rose) 25%, transparent)",
                            borderRadius: 6, display: "flex", flexDirection: "column", gap: 4,
                          }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 700, color: "var(--danger)" }}>
                              <AlertTriangle size={11} />
                              Snapshot health issues detected
                            </div>
                            {issues.map((issue) => (
                              <div key={issue} style={{ fontSize: 10.5, color: "var(--paper-faint)", paddingLeft: 16, lineHeight: 1.4 }}>
                                • {issue}
                              </div>
                            ))}
                            <div style={{ fontSize: 10, color: "var(--paper-faint)", marginTop: 2, paddingLeft: 16, lineHeight: 1.4 }}>
                              Intact fields will still be applied on restore; missing fields are skipped.
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div style={{ display: "flex", gap: 6, flexShrink: 0, alignSelf: "center" }}>
                        <button
                          className="btn btn-ghost sm"
                          onClick={() => handleUntrash(v)}
                          disabled={isBusy}
                          style={{ display: "flex", alignItems: "center", gap: 5 }}
                          title="Move back to active snapshots"
                        >
                          {isBusy ? <Loader2 size={12} className="spin" /> : <RotateCcw size={12} />}
                          Restore
                        </button>
                        <button
                          className="btn btn-danger sm"
                          onClick={() => handlePermanentDelete(v)}
                          disabled={isBusy}
                          title="Permanently delete"
                          style={{ display: "flex", alignItems: "center", gap: 5 }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}
