import { useEffect, useState } from "react";
import { Eye, EyeOff, Save, Plus, Trash2, Copy, Sun, Moon, Monitor } from "lucide-react";
import { api } from "../api";

const LS_PRESETS = "founder.extras.presets";
interface Preset { id: string; name: string; system: string; }
const loadPresets = (): Preset[] => { try { return JSON.parse(localStorage.getItem(LS_PRESETS) ?? "[]"); } catch { return []; } };
const savePresets = (p: Preset[]) => localStorage.setItem(LS_PRESETS, JSON.stringify(p));

type Theme = "dark" | "light" | "system";
const getTheme = (): Theme => (localStorage.getItem("founder.theme") as Theme) ?? "dark";
const setThemeLS = (t: Theme) => {
  localStorage.setItem("founder.theme", t);
  if (t === "system") { const prefer = window.matchMedia("(prefers-color-scheme: dark)").matches; document.documentElement.setAttribute("data-theme", prefer ? "dark" : "light"); }
  else document.documentElement.setAttribute("data-theme", t);
};

export function ExtrasView() {
  const [theme, setThemeState]    = useState<Theme>(getTheme);
  const [braveKey, setBraveKey]   = useState("");
  const [savedBrave, setSavedBrave] = useState(false);
  const [showBrave, setShowBrave] = useState(false);
  const [braveLoading, setBraveLoading] = useState(false);
  const [presets, setPresets]     = useState<Preset[]>(loadPresets);
  const [editPreset, setEditPreset] = useState<Preset | null>(null);
  const [newName, setNewName]     = useState("");
  const [newSys, setNewSys]       = useState("");
  const [totp2fa, setTotp2fa]     = useState({ secret: "", uri: "" });
  const [twoFaEnabled, setTwoFaEnabled] = useState(false);

  useEffect(() => {
    // Load brave key status
    api.revealToolKey("brave").then(r => { if (r.key) { setBraveKey(r.key); setSavedBrave(true); } }).catch(() => {});
  }, []);

  const applyTheme = (t: Theme) => { setThemeState(t); setThemeLS(t); };

  const saveBrave = async () => {
    if (!braveKey.trim()) return;
    setBraveLoading(true);
    try {
      await api.setToolKey("brave", braveKey.trim());
      setSavedBrave(true);
    } catch { /* */ } finally { setBraveLoading(false); }
  };

  const revealBrave = async () => {
    if (showBrave) { setShowBrave(false); return; }
    const r = await api.revealToolKey("brave").catch(() => ({ key: null }));
    if (r.key) { setBraveKey(r.key); setShowBrave(true); }
  };

  const addPreset = () => {
    if (!newName.trim()) return;
    const p: Preset = { id: `${Date.now()}`, name: newName.trim(), system: newSys.trim() };
    const next = [...presets, p]; setPresets(next); savePresets(next); setNewName(""); setNewSys("");
  };

  const delPreset = (id: string) => {
    const next = presets.filter(p => p.id !== id); setPresets(next); savePresets(next);
    if (editPreset?.id === id) setEditPreset(null);
  };

  const savePreset = (p: Preset) => {
    const next = presets.map(x => x.id === p.id ? p : x); setPresets(next); savePresets(next); setEditPreset(null);
  };

  const gen2FA = () => {
    const secret = Array.from({ length: 16 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[Math.floor(Math.random() * 32)]).join("");
    const uri = `otpauth://totp/TheFounder?secret=${secret}&issuer=TheFounder`;
    setTotp2fa({ secret, uri }); setTwoFaEnabled(true);
  };

  const THEMES: { id: Theme; icon: React.ReactNode; label: string }[] = [
    { id: "dark",   icon: <Moon size={13} />,    label: "Dark" },
    { id: "light",  icon: <Sun size={13} />,     label: "Light" },
    { id: "system", icon: <Monitor size={13} />, label: "System" },
  ];

  return (
    <div style={{ height: "100%", overflowY: "auto", padding: "28px 36px", maxWidth: 900 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 28 }}>Extras &amp; Config</h1>

      {/* THEME */}
      <section style={{ marginBottom: 36 }}>
        <div className="shead" style={{ marginBottom: 14 }}>Appearance</div>
        <div style={{ display: "flex", gap: 8 }}>
          {THEMES.map(t => (
            <button key={t.id} className={`btn btn-ghost${theme === t.id ? " active" : ""}`} onClick={() => applyTheme(t.id)} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </section>

      {/* BRAVE SEARCH API */}
      <section style={{ marginBottom: 36 }}>
        <div className="shead" style={{ marginBottom: 6 }}>Brave Search API key</div>
        <p style={{ fontSize: 12, color: "var(--paper-faint)", marginBottom: 12 }}>
          Required for the <code>web_search</code> tool. Get a free key at <strong>api.search.brave.com</strong>.
        </p>
        <div style={{ display: "flex", gap: 8, alignItems: "center", maxWidth: 480 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <input className="text-in" type={showBrave ? "text" : "password"}
              value={braveKey} onChange={e => { setBraveKey(e.target.value); setSavedBrave(false); }}
              placeholder="BSA…" style={{ width: "100%", paddingRight: 36 }} />
            <button className="icon-btn" onClick={revealBrave} title={showBrave ? "Hide key" : "Reveal key"} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)" }}>
              {showBrave ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
          </div>
          <button className="btn btn-primary" onClick={saveBrave} disabled={braveLoading || !braveKey.trim()}>
            <Save size={13} /> {savedBrave ? "Saved" : "Save"}
          </button>
        </div>
        {savedBrave && <div style={{ fontSize: 11, color: "var(--green)", marginTop: 6 }}>✓ Brave Search key saved</div>}
      </section>

      {/* PROMPT PRESETS */}
      <section style={{ marginBottom: 36 }}>
        <div className="shead" style={{ marginBottom: 12 }}>System prompt presets</div>
        <p style={{ fontSize: 12, color: "var(--paper-faint)", marginBottom: 14 }}>
          Save system prompts for quick reuse in Chat and Compare.
        </p>
        {/* Add new */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16, maxWidth: 560 }}>
          <input className="text-in" placeholder="Preset name" value={newName} onChange={e => setNewName(e.target.value)} />
          <textarea className="text-in area" rows={3} style={{ resize: "vertical" }} placeholder="System prompt text…" value={newSys} onChange={e => setNewSys(e.target.value)} />
          <button className="btn btn-primary sm" onClick={addPreset} disabled={!newName.trim()} style={{ alignSelf: "flex-start" }}>
            <Plus size={12} /> Add preset
          </button>
        </div>
        {/* List */}
        {presets.length === 0 && <p style={{ fontSize: 12, color: "var(--paper-faint)" }}>No presets saved yet.</p>}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 560 }}>
          {presets.map(p => (
            <div key={p.id} style={{ background: "var(--ink-850)", border: "1px solid var(--line-soft)", borderRadius: 8, padding: "12px 14px" }}>
              {editPreset?.id === p.id ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <input className="text-in" value={editPreset.name} onChange={e => setEditPreset({ ...editPreset, name: e.target.value })} />
                  <textarea className="text-in area" rows={3} style={{ resize: "vertical" }} value={editPreset.system} onChange={e => setEditPreset({ ...editPreset, system: e.target.value })} />
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn btn-primary sm" onClick={() => savePreset(editPreset)}>Save</button>
                    <button className="btn btn-ghost sm" onClick={() => setEditPreset(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{p.name}</div>
                    <div style={{ fontSize: 12, color: "var(--paper-faint)", marginTop: 3, whiteSpace: "pre-wrap", lineClamp: 2, overflow: "hidden" }}>{p.system.slice(0, 120)}{p.system.length > 120 ? "…" : ""}</div>
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button className="icon-btn" onClick={() => navigator.clipboard.writeText(p.system)} title="Copy"><Copy size={12} /></button>
                    <button className="icon-btn" onClick={() => setEditPreset(p)} title="Edit"><Save size={12} /></button>
                    <button className="icon-btn" onClick={() => delPreset(p.id)} title="Delete"><Trash2 size={12} /></button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 2FA */}
      <section style={{ marginBottom: 36 }}>
        <div className="shead" style={{ marginBottom: 6 }}>Two-factor authentication (2FA)</div>
        <p style={{ fontSize: 12, color: "var(--paper-faint)", marginBottom: 12 }}>
          Generate a TOTP secret for use with an authenticator app (Google Authenticator, Authy, etc.). This is a local setup guide only — server-side enforcement is not yet implemented.
        </p>
        {!twoFaEnabled ? (
          <button className="btn btn-ghost" onClick={gen2FA}>Generate 2FA secret</button>
        ) : (
          <div style={{ maxWidth: 440, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ background: "var(--ink-850)", border: "1px solid var(--line-soft)", borderRadius: 8, padding: "14px 16px" }}>
              <div style={{ fontSize: 12, color: "var(--paper-faint)", marginBottom: 6 }}>Secret key (add to your authenticator app)</div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, letterSpacing: 2, display: "flex", alignItems: "center", gap: 10 }}>
                {totp2fa.secret}
                <button className="icon-btn" onClick={() => navigator.clipboard.writeText(totp2fa.secret)} title="Copy secret key"><Copy size={12} /></button>
              </div>
            </div>
            <div style={{ background: "var(--ink-850)", border: "1px solid var(--line-soft)", borderRadius: 8, padding: "14px 16px" }}>
              <div style={{ fontSize: 12, color: "var(--paper-faint)", marginBottom: 6 }}>OTP Auth URI (scan with QR app)</div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, wordBreak: "break-all", color: "var(--paper-dim)" }}>{totp2fa.uri}</div>
              <button className="icon-btn" style={{ marginTop: 6 }} onClick={() => navigator.clipboard.writeText(totp2fa.uri)}><Copy size={12} /> Copy URI</button>
            </div>
            <div className="alert alert-warn" style={{ fontSize: 12 }}>
              Store this secret securely. Regenerating will create a new secret.
            </div>
            <button className="btn btn-ghost sm" onClick={gen2FA}>Regenerate</button>
          </div>
        )}
      </section>
    </div>
  );
}
