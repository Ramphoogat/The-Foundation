import { useEffect, useRef, useState } from "react";
import { Plug, Check, X, Send, Loader2, Plus, Trash2 } from "lucide-react";
import type { Gateway, GatewayPlatform } from "@founder/shared";
import { api } from "../api";

// Connect the agency to outside platforms. Telegram, Slack, Discord, SMS (Twilio) and Home
// Assistant are LIVE — the "Send test" button calls the real platform API. Webhooks are a live
// inbound endpoint. The remaining OAuth/SMTP platforms are clearly marked as still pending.

const ICON: Record<GatewayPlatform, string> = {
  telegram: "✈️", whatsapp: "🟢", discord: "🎮", slack: "💬", email: "✉️", sms: "📱",
  wechat: "🟩", "home-assistant": "🏠", webhook: "🪝",
};

const FIELDS: Partial<Record<GatewayPlatform, { key: string; label: string; secret?: boolean }[]>> = {
  telegram: [{ key: "botToken", label: "Bot token", secret: true }, { key: "chatId", label: "Chat ID" }],
  whatsapp: [{ key: "phoneId", label: "Phone number ID" }, { key: "token", label: "Access token", secret: true }],
  discord: [{ key: "botToken", label: "Bot token", secret: true }, { key: "channelId", label: "Channel ID" }],
  slack: [{ key: "botToken", label: "Bot token (xoxb-…)", secret: true }, { key: "channel", label: "Channel" }],
  email: [{ key: "host", label: "SMTP host" }, { key: "user", label: "User" }, { key: "pass", label: "Password", secret: true }],
  sms: [{ key: "sid", label: "Twilio SID" }, { key: "token", label: "Auth token", secret: true }, { key: "from", label: "From number" }, { key: "to", label: "To number" }],
  wechat: [{ key: "appId", label: "App ID" }, { key: "appSecret", label: "App secret", secret: true }],
  "home-assistant": [{ key: "baseUrl", label: "Base URL" }, { key: "token", label: "Long-lived token", secret: true }],
  webhook: [{ key: "label", label: "Label / note" }],
};

// ── Custom gateways (localStorage) ───────────────────────────────────────────

const CUSTOM_KEY = "founder.custom-gateways";

interface CustomGateway {
  id: string;
  name: string;
  emoji: string;
  description: string;
  webhookUrl?: string;
  apiKey?: string;
}

function loadCustom(): CustomGateway[] {
  try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "[]"); } catch { return []; }
}
function saveCustom(list: CustomGateway[]) {
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
}

const EMOJI_PRESETS = ["🔌", "🤖", "🌐", "📡", "🔗", "⚡", "🛰️", "📲", "🔒", "🧩", "🎯", "💡"];

// ── View ──────────────────────────────────────────────────────────────────────

export function GatewaysView() {
  const [gateways, setGateways] = useState<Gateway[]>([]);
  const [editing, setEditing] = useState<GatewayPlatform | null>(null);
  const [custom, setCustom] = useState<CustomGateway[]>(loadCustom);
  const [showAdd, setShowAdd] = useState(false);

  const refresh = () => api.gateways().then(setGateways).catch(() => {});
  useEffect(() => { refresh(); }, []);

  const deleteCustom = (id: string) => {
    const next = custom.filter((c) => c.id !== id);
    setCustom(next);
    saveCustom(next);
  };

  const addCustom = (cg: CustomGateway) => {
    const next = [...custom, cg];
    setCustom(next);
    saveCustom(next);
    setShowAdd(false);
  };

  return (
    <div className="page page-scroll">
      <header className="page-head">
        <div style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}><Plug size={18} /> Gateways</h2>
          <button className="btn btn-primary sm" onClick={() => setShowAdd(true)}>
            <Plus size={14} /> Add Gateway
          </button>
        </div>
        <p>Connect the agency to outside platforms. Telegram, Slack, Discord, SMS, Home Assistant and Webhooks are live — test them in real time.</p>
      </header>

      <div className="gw-grid">
        {gateways.map((g) => (
          <GatewayCard key={g.platform} g={g} onConfigure={() => setEditing(g.platform)} />
        ))}
        {custom.map((cg) => (
          <CustomGatewayCard key={cg.id} cg={cg} onDelete={() => deleteCustom(cg.id)} />
        ))}
      </div>

      {editing && (
        <ConfigModal
          gateway={gateways.find((g) => g.platform === editing)!}
          fields={FIELDS[editing] ?? []}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(); }}
        />
      )}

      {showAdd && (
        <AddGatewayModal onClose={() => setShowAdd(false)} onAdd={addCustom} />
      )}
    </div>
  );
}

function GatewayCard({ g, onConfigure }: { g: Gateway; onConfigure: () => void }) {
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const runTest = async () => {
    setBusy(true);
    setTest(null);
    try {
      const r = await api.testGateway(g.platform);
      setTest({ ok: r.ok, msg: r.ok ? "sent ✓" : (r.error ?? "failed").slice(0, 80) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`gw-card ${g.status}`}>
      <div className="gw-top">
        <span className="gw-icon">{ICON[g.platform]}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="gw-name">{g.label}</div>
          <div className={`gw-status ${g.status}`}>
            {g.status === "connected" ? <><Check size={11} /> connected</> : g.status}
            {g.functional ? <span className="gw-live">live</span> : <span className="gw-soon">adapter pending</span>}
          </div>
        </div>
      </div>
      <p className="gw-hint">{g.hint}</p>
      <div className="gw-actions">
        <button className="btn btn-ghost sm" onClick={onConfigure}>
          {g.status === "connected" ? "Configure" : "Connect"}
        </button>
        {g.functional && g.status === "connected" && g.platform !== "webhook" && (
          <button className="btn btn-ghost sm" disabled={busy} onClick={runTest}>
            {busy ? <Loader2 size={13} className="spin" /> : <Send size={13} />} Test
          </button>
        )}
        {test && <span className={test.ok ? "test-ok" : "test-bad"}>{test.msg}</span>}
      </div>
    </div>
  );
}

function CustomGatewayCard({ cg, onDelete }: { cg: CustomGateway; onDelete: () => void }) {
  const [confirmDel, setConfirmDel] = useState(false);

  return (
    <div className="gw-card disconnected">
      <div className="gw-top">
        <span className="gw-icon">{cg.emoji}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="gw-name">{cg.name}</div>
          <div className="gw-status disconnected">
            custom <span className="gw-soon">user-defined</span>
          </div>
        </div>
        <button
          className="icon-btn"
          title="Remove"
          style={{ color: "var(--rose)", opacity: 0.7 }}
          onClick={() => setConfirmDel(true)}
        >
          <Trash2 size={14} />
        </button>
      </div>
      {cg.description && <p className="gw-hint">{cg.description}</p>}
      {cg.webhookUrl && (
        <p className="gw-hint" style={{ opacity: 0.6, fontSize: 11, wordBreak: "break-all" }}>
          {cg.webhookUrl}
        </p>
      )}

      {confirmDel && (
        <div className="gw-confirm-del">
          <span>Remove this gateway?</span>
          <button className="btn btn-ghost sm" style={{ color: "var(--rose)" }} onClick={onDelete}>Yes, remove</button>
          <button className="btn btn-ghost sm" onClick={() => setConfirmDel(false)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

function AddGatewayModal({ onClose, onAdd }: { onClose: () => void; onAdd: (cg: CustomGateway) => void }) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🔌");
  const [description, setDescription] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const handleIconFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setEmoji(reader.result as string);
    reader.readAsDataURL(file);
  };

  const isDataUrl = emoji.startsWith("data:");

  const submit = () => {
    if (!name.trim()) return;
    onAdd({
      id: `cg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim(),
      emoji,
      description: description.trim(),
      webhookUrl: webhookUrl.trim() || undefined,
      apiKey: apiKey.trim() || undefined,
    });
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="roster" style={{ width: "min(480px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="roster-head">
          <h3>Add Custom Gateway</h3>
          <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>
        <div className="roster-body">

          {/* Icon picker */}
          <div className="field">
            <span>Icon</span>
            <div className="gw-emoji-picker">
              <div className="gw-emoji-presets">
                {EMOJI_PRESETS.map((e) => (
                  <button
                    key={e}
                    className={`gw-emoji-btn ${!isDataUrl && emoji === e ? "active" : ""}`}
                    onClick={() => setEmoji(e)}
                  >
                    {e}
                  </button>
                ))}
              </div>
              <div className="gw-emoji-custom-row">
                <input
                  className="text-in"
                  placeholder="Or type any emoji…"
                  value={isDataUrl ? "" : emoji}
                  onChange={(e) => setEmoji(e.target.value || "🔌")}
                  style={{ flex: 1 }}
                />
                <button className="btn btn-ghost sm" onClick={() => fileRef.current?.click()}>
                  Upload image
                </button>
                <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleIconFile} />
              </div>
              {isDataUrl && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                  <img src={emoji} alt="icon" style={{ width: 32, height: 32, borderRadius: 6, objectFit: "cover" }} />
                  <button className="btn btn-ghost sm" onClick={() => setEmoji("🔌")}>Remove</button>
                </div>
              )}
            </div>
          </div>

          <label className="field">
            <span>Name <span style={{ color: "var(--rose)" }}>*</span></span>
            <input
              className="text-in"
              placeholder="e.g. My CRM, Internal API…"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <label className="field">
            <span>Description</span>
            <input
              className="text-in"
              placeholder="What does this gateway connect to?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          <label className="field">
            <span>Webhook / API URL</span>
            <input
              className="text-in"
              placeholder="https://…"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
            />
          </label>

          <label className="field">
            <span>API Key · secret</span>
            <input
              className="text-in"
              type="password"
              placeholder="Stored locally only"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </label>

          <div style={{ textAlign: "right", marginTop: 8 }}>
            <button className="btn btn-primary" disabled={!name.trim()} onClick={submit}>
              Add Gateway
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ConfigModal({
  gateway,
  fields,
  onClose,
  onSaved,
}: {
  gateway: Gateway;
  fields: { key: string; label: string; secret?: boolean }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [vals, setVals] = useState<Record<string, string>>({ ...gateway.config });
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const config: Record<string, string> = {};
    const secrets: Record<string, string> = {};
    for (const f of fields) {
      const v = vals[f.key] ?? "";
      if (!v) continue;
      if (f.secret) secrets[f.key] = v;
      else config[f.key] = v;
    }
    try {
      await api.updateGateway(gateway.platform, { config, secrets });
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="roster" style={{ width: "min(520px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="roster-head">
          <h3>Connect {gateway.label}</h3>
          <button className="icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>
        <div className="roster-body">
          {gateway.platform === "webhook" && (
            <div className="banner" style={{ marginBottom: 16 }}>
              Live endpoint: <code>POST /api/gateways/webhook/&lt;token&gt;</code> with{" "}
              <code>{`{ "desire": "build X" }`}</code> launches a mission.
            </div>
          )}
          {gateway.functional && gateway.platform !== "webhook" && (
            <div className="banner" style={{ marginBottom: 16 }}>
              Live adapter — after saving, use "Test" on the card to send a real message.
            </div>
          )}
          {!gateway.functional && (
            <div className="banner warn" style={{ marginBottom: 16 }}>
              Credentials are stored securely. The outbound adapter for {gateway.label} (OAuth/SMTP)
              is still being built — saving registers the connection.
            </div>
          )}
          {fields.map((f) => (
            <label className="field" key={f.key}>
              <span>{f.label}{f.secret ? " · secret" : ""}</span>
              <input
                className="text-in"
                type={f.secret ? "password" : "text"}
                value={vals[f.key] ?? ""}
                onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            </label>
          ))}
          <div style={{ textAlign: "right", marginTop: 8 }}>
            <button className="btn btn-primary" disabled={busy} onClick={save}>Save connection</button>
          </div>
        </div>
      </div>
    </div>
  );
}
