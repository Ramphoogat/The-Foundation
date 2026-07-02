import { useEffect, useRef, useState } from "react";
import {
  Loader2, Sparkles, Copy, Check, RefreshCw,
  Tag, Zap, AlignLeft, Pen, ChevronDown, X,
} from "lucide-react";
import { streamChat } from "../streamChat";
import { api } from "../api";

// ── Label metadata ──────────────────────────────────────────────────────────
const LABEL_META: Record<string, { color: string; bg: string; icon: string }> = {
  "urgent":        { color: "#ff7a6b", bg: "rgba(255,122,107,.12)", icon: "⚡" },
  "action-needed": { color: "#e8b04b", bg: "rgba(232,176,75,.12)",  icon: "✦" },
  "follow-up":     { color: "#b69cff", bg: "rgba(182,156,255,.12)", icon: "↩" },
  "info":          { color: "#5fe3a1", bg: "rgba(95,227,161,.12)",  icon: "ℹ" },
  "receipt":       { color: "#64c8ff", bg: "rgba(100,200,255,.12)", icon: "◈" },
  "newsletter":    { color: "#9aa0ab", bg: "rgba(154,160,171,.12)", icon: "◆" },
  "spam":          { color: "#ff4d4d", bg: "rgba(255,77,77,.12)",   icon: "⊘" },
};

// ── Types ────────────────────────────────────────────────────────────────────
interface TriageResult { labels: string[]; summary: string; }
type Phase = "idle" | "triage" | "reply" | "done";

export function EmailView() {
  const [rawEmail, setRawEmail]   = useState("");
  const [model, setModel]         = useState("");
  const [models, setModels]       = useState<{ id: string; label: string }[]>([]);
  const [phase, setPhase]         = useState<Phase>("idle");
  const [triage, setTriage]       = useState<TriageResult | null>(null);
  const [replyText, setReplyText] = useState("");
  const [copied, setCopied]       = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const replyRef                  = useRef<HTMLTextAreaElement>(null);
  const streamBuf                 = useRef("");

  useEffect(() => {
    api.settings().then(b => {
      setModels(b.models ?? []);
      setModel(b.settings?.defaultModel ?? "");
    }).catch(() => {});
  }, []);

  // Auto-scroll reply textarea as text streams in
  useEffect(() => {
    if (replyRef.current) {
      replyRef.current.scrollTop = replyRef.current.scrollHeight;
    }
  }, [replyText]);

  const reset = () => {
    setPhase("idle"); setTriage(null);
    setReplyText(""); setError(null);
    streamBuf.current = "";
  };

  const analyze = async () => {
    if (!rawEmail.trim() || !model || phase !== "idle") return;
    setError(null); setTriage(null); setReplyText(""); streamBuf.current = "";

    // ── Phase 1: triage (labels + summary) ────────────────────────────────
    setPhase("triage");
    const triageSystem = `You are an email triage assistant. Analyze the email and respond with ONLY a JSON object, no markdown:
{
  "labels": [/* pick from: urgent, action-needed, follow-up, info, receipt, newsletter, spam */],
  "summary": "one crisp sentence"
}`;

    let triageBuf = "";
    let triageOk = false;
    await streamChat(
      model, triageSystem,
      [{ role: "user", content: rawEmail }],
      chunk => { triageBuf += chunk; },
      () => {
        try {
          const parsed = JSON.parse(triageBuf.trim());
          setTriage(parsed);
          triageOk = true;
        } catch {
          setTriage({ labels: [], summary: triageBuf.slice(0, 200) });
          triageOk = true;
        }
      },
      err => { setError(err); setPhase("idle"); },
    );

    if (!triageOk) return;

    // ── Phase 2: stream reply draft live ──────────────────────────────────
    setPhase("reply");
    const replySystem = `You are an expert email writer. Write a professional, warm, and concise reply to the email below.
Output ONLY the reply text — no subject line prefix, no "Subject:", no extra labels. Just the reply body, ready to send.`;

    streamBuf.current = "";
    await streamChat(
      model, replySystem,
      [{ role: "user", content: `Write a reply to this email:\n\n${rawEmail}` }],
      chunk => {
        streamBuf.current += chunk;
        setReplyText(streamBuf.current);
      },
      () => { setPhase("done"); },
      err => { setError(err); setPhase(triage ? "done" : "idle"); },
    );
  };

  const regenerateReply = async () => {
    if (!rawEmail.trim() || !model || phase === "triage" || phase === "reply") return;
    setReplyText(""); streamBuf.current = "";
    setPhase("reply");

    await streamChat(
      model,
      "You are an expert email writer. Write a professional, warm, and concise reply. Output ONLY the reply body.",
      [{ role: "user", content: `Write a fresh, different reply to this email:\n\n${rawEmail}` }],
      chunk => { streamBuf.current += chunk; setReplyText(streamBuf.current); },
      () => setPhase("done"),
      err => { setError(err); setPhase("done"); },
    );
  };

  const copyReply = () => {
    navigator.clipboard.writeText(replyText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const busy = phase === "triage" || phase === "reply";

  return (
    <div className="email-shell">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="email-header">
        <div className="email-header-left">
          <span className="email-wordmark">INBOX</span>
          <span className="email-sep" />
          <span className="email-subtitle">AI triage + reply drafting</span>
        </div>
        <div className="email-header-right">
          <div className="email-model-wrap">
            <Sparkles size={12} className="email-model-icon" />
            <select
              className="email-model-select"
              value={model}
              onChange={e => setModel(e.target.value)}
              disabled={busy}
            >
              <option value="">select model</option>
              {models.filter((m, i, arr) => arr.findIndex(x => x.id === m.id) === i).map(m => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
            <ChevronDown size={11} className="email-model-chevron" />
          </div>
          {(phase !== "idle") && (
            <button className="email-reset-btn" onClick={reset} title="Start over">
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* ── Body ───────────────────────────────────────────────────────────── */}
      <div className="email-body">
        {/* Left pane: compose / paste */}
        <div className="email-pane email-pane-left">
          <div className="email-pane-head">
            <span className="email-pane-label">RAW EMAIL</span>
            <span className="email-char-count">{rawEmail.length > 0 ? `${rawEmail.length} chars` : ""}</span>
          </div>
          <textarea
            className="email-raw-input"
            placeholder={"Paste the full email here —\nsubject line, headers, body, thread…"}
            value={rawEmail}
            onChange={e => { setRawEmail(e.target.value); if (phase !== "idle") reset(); }}
            disabled={busy}
            spellCheck={false}
          />
          <div className="email-actions-bar">
            <button
              className={`email-analyze-btn${busy ? " loading" : ""}${!rawEmail.trim() || !model ? " dim" : ""}`}
              onClick={analyze}
              disabled={!rawEmail.trim() || !model || busy}
            >
              {phase === "triage" ? (
                <><Loader2 size={14} className="spin" /> Reading…</>
              ) : phase === "reply" ? (
                <><Loader2 size={14} className="spin" /> Drafting…</>
              ) : (
                <><Zap size={14} /> Analyze &amp; Draft</>
              )}
            </button>
          </div>
        </div>

        {/* Right pane: results */}
        <div className="email-pane email-pane-right">
          {/* Empty state */}
          {phase === "idle" && !triage && (
            <div className="email-empty">
              <div className="email-empty-glyph">✉</div>
              <p className="email-empty-title">Paste an email to begin</p>
              <p className="email-empty-sub">Labels, summary, and a live reply draft in seconds.</p>
            </div>
          )}

          {/* Triage loading skeleton */}
          {phase === "triage" && (
            <div className="email-loading-state">
              <div className="email-loading-row">
                <Loader2 size={13} className="spin" style={{ color: "var(--gold)" }} />
                <span>Reading and classifying…</span>
              </div>
              <div className="email-skeleton-labels">
                <div className="email-skel" style={{ width: 64 }} />
                <div className="email-skel" style={{ width: 88 }} />
                <div className="email-skel" style={{ width: 56 }} />
              </div>
              <div className="email-skel" style={{ width: "90%", height: 14, marginTop: 12 }} />
              <div className="email-skel" style={{ width: "70%", height: 14, marginTop: 6 }} />
            </div>
          )}

          {/* Results */}
          {triage && (
            <div className="email-results">
              {/* Labels */}
              <div className="email-result-block">
                <div className="email-result-head">
                  <Tag size={11} />
                  <span>Labels</span>
                </div>
                <div className="email-labels-row">
                  {triage.labels.length === 0 && (
                    <span className="email-no-labels">No labels detected</span>
                  )}
                  {triage.labels.map(l => {
                    const meta = LABEL_META[l] ?? { color: "var(--paper-dim)", bg: "rgba(154,160,171,.1)", icon: "·" };
                    return (
                      <span key={l} className="email-label-chip" style={{ color: meta.color, background: meta.bg, borderColor: meta.color + "30" }}>
                        <span className="email-label-icon">{meta.icon}</span> {l}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Summary */}
              <div className="email-result-block">
                <div className="email-result-head">
                  <AlignLeft size={11} />
                  <span>Summary</span>
                </div>
                <p className="email-summary-text">{triage.summary}</p>
              </div>

              {/* Reply draft — streams live */}
              <div className="email-result-block email-reply-block">
                <div className="email-result-head">
                  <Pen size={11} />
                  <span>Reply Draft</span>
                  {phase === "reply" && (
                    <span className="email-live-badge">
                      <span className="email-live-dot" />
                      LIVE
                    </span>
                  )}
                  {phase === "done" && replyText && (
                    <div className="email-reply-actions">
                      <button className="email-icon-btn" onClick={regenerateReply} title="Regenerate">
                        <RefreshCw size={11} />
                      </button>
                      <button className="email-icon-btn" onClick={copyReply} title="Copy">
                        {copied ? <Check size={11} style={{ color: "var(--phosphor)" }} /> : <Copy size={11} />}
                      </button>
                    </div>
                  )}
                </div>

                {(phase === "reply" || replyText) ? (
                  <div className="email-reply-wrap">
                    <textarea
                      ref={replyRef}
                      className="email-reply-textarea"
                      value={replyText}
                      onChange={e => setReplyText(e.target.value)}
                      readOnly={phase === "reply"}
                      placeholder="Reply drafting…"
                    />
                    {phase === "reply" && <span className="email-stream-caret" />}
                  </div>
                ) : (
                  <div className="email-reply-placeholder">
                    <Loader2 size={16} className="spin" style={{ color: "var(--paper-faint)" }} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="email-error">
              <span className="email-error-icon">⚠</span>
              {error}
              <button onClick={() => setError(null)} className="email-error-close"><X size={12} /></button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
