import { useCallback, useEffect, useRef, useState } from "react";
import { Send, Loader2, Plus, Trash2, Settings2, ChevronDown, Brain, Zap, ChevronRight } from "lucide-react";
import type { ModelInfo, MemoryNote, Agent } from "@founder/shared";
import { api } from "../api";
import { Markdown } from "../markdown";
import { streamChat, streamFusion } from "../streamChat";
import type { ChatMessage, FusionModelResult } from "../streamChat";

interface Convo { id: string; title: string; messages: ChatMessage[]; }

const PROVIDER_LABELS: Record<string, string> = {
  anthropic: "Anthropic", openai: "OpenAI", google: "Google", xai: "xAI (Grok)",
  mistral: "Mistral AI", deepseek: "DeepSeek", groq: "Groq", openrouter: "OpenRouter",
  ollama: "Local (Ollama)", nvidia: "NVIDIA NIM", zai: "Z.AI", "agent-router": "AgentRouter", "openai-compat": "Custom",
};

function groupModelsByProvider(models: import("@founder/shared").ModelInfo[]) {
  const order: string[] = [];
  const map = new Map<string, typeof models>();
  for (const m of models) {
    if (!map.has(m.provider)) { map.set(m.provider, []); order.push(m.provider); }
    map.get(m.provider)!.push(m);
  }
  return order.map(p => ({ provider: p, label: PROVIDER_LABELS[p] ?? p, models: map.get(p)! }));
}

const LS_CONVOS        = "founder.chat.convos";
const LS_MODEL         = "founder.chat.model";
const LS_SYS           = "founder.chat.system";
const LS_FUSION        = "founder.chat.fusion";
const LS_FUSION_MODELS = "founder.chat.fusion.models";

const loadConvos = (): Convo[] => { try { return JSON.parse(localStorage.getItem(LS_CONVOS) ?? "[]"); } catch { return []; } };
const saveConvos = (cs: Convo[]) => localStorage.setItem(LS_CONVOS, JSON.stringify(cs));

export function ChatView() {
  const [models, setModels]               = useState<ModelInfo[]>([]);
  const [model, setModel]                 = useState(() => localStorage.getItem(LS_MODEL) ?? "");
  const [sysPrompt, setSysPrompt]         = useState(() => localStorage.getItem(LS_SYS) ?? "");
  const [showCfg, setShowCfg]             = useState(false);
  const [agents, setAgents]               = useState<Agent[]>([]);
  const [memories, setMemories]           = useState<MemoryNote[]>([]);
  const [useMemory, setUseMemory]         = useState(false);
  const [convos, setConvos]               = useState<Convo[]>(loadConvos);
  const [activeId, setActiveId]           = useState<string | null>(() => loadConvos()[0]?.id ?? null);
  const [draft, setDraft]                 = useState("");
  const [streaming, setStreaming]         = useState(false);
  const [streamText, setStreamText]       = useState("");

  // Fusion state
  const [fusionMode, setFusionMode]       = useState(() => localStorage.getItem(LS_FUSION) === "1");
  const [fusionModels, setFusionModels]   = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(LS_FUSION_MODELS) ?? "[]"); } catch { return []; } });
  const [fusionResults, setFusionResults] = useState<FusionModelResult[]>([]);
  const [fusionPhase, setFusionPhase]     = useState<"idle" | "querying" | "synthesizing">("idle");
  const [expandedModels, setExpandedModels] = useState<Set<string>>(new Set());

  const endRef = useRef<HTMLDivElement>(null);
  const active = convos.find(c => c.id === activeId) ?? null;

  useEffect(() => {
    api.settings().then(b => {
      setModels(b.models);
      if (!localStorage.getItem(LS_MODEL)) setModel(b.settings.defaultModel);
    }).catch(() => {});
    api.memories().then(setMemories).catch(() => {});
    api.agents().then(setAgents).catch(() => {});
  }, []);

  useEffect(() => { localStorage.setItem(LS_MODEL, model); }, [model]);
  useEffect(() => { localStorage.setItem(LS_SYS, sysPrompt); }, [sysPrompt]);
  useEffect(() => { localStorage.setItem(LS_FUSION, fusionMode ? "1" : "0"); }, [fusionMode]);
  useEffect(() => { localStorage.setItem(LS_FUSION_MODELS, JSON.stringify(fusionModels)); }, [fusionModels]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [active?.messages.length, streamText]);

  const newConvo = () => {
    const c: Convo = { id: `${Date.now()}`, title: "New chat", messages: [] };
    const next = [c, ...convos]; setConvos(next); saveConvos(next); setActiveId(c.id);
  };

  const delConvo = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = convos.filter(c => c.id !== id); setConvos(next); saveConvos(next);
    if (activeId === id) setActiveId(next[0]?.id ?? null);
  };

  const buildSystem = () => {
    let base = sysPrompt.trim() || "You are a helpful, knowledgeable AI assistant.";
    if (useMemory) {
      const notes = memories.filter(m => m.scope === "global");
      if (notes.length) base += "\n\nMEMORY:\n" + notes.map(n => `- ${n.title}: ${n.content}`).join("\n");
    }
    return base;
  };

  const toggleFusionModel = (id: string) => {
    setFusionModels(prev => prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id]);
  };

  const send = useCallback(async () => {
    const isFusion = fusionMode && fusionModels.length >= 2;
    if (!draft.trim() || streaming) return;
    if (isFusion ? fusionModels.length < 2 : !model) return;

    let convo = convos.find(c => c.id === activeId);
    if (!convo) {
      const c: Convo = { id: `${Date.now()}`, title: draft.slice(0, 48), messages: [] };
      const next = [c, ...convos]; setConvos(next); saveConvos(next); setActiveId(c.id); convo = c;
    }
    const userMsg: ChatMessage = { role: "user", content: draft.trim() };
    const next = [...convo.messages, userMsg];
    const title = convo.messages.length === 0 ? draft.slice(0, 48) : convo.title;
    const patch = (msgs: ChatMessage[]) => setConvos(prev => {
      const u = prev.map(c => c.id === convo!.id ? { ...c, messages: msgs, title } : c);
      saveConvos(u); return u;
    });
    patch(next); setDraft(""); setStreaming(true); setStreamText("");

    if (isFusion) {
      setFusionResults([]); setFusionPhase("querying"); setExpandedModels(new Set());
      let full = "";
      await streamFusion(
        fusionModels,
        buildSystem(),
        next,
        (r) => { setFusionResults(prev => [...prev, r]); setFusionPhase("synthesizing"); },
        (chunk) => { full += chunk; setStreamText(full); },
        () => {
          patch([...next, { role: "assistant", content: full }]);
          setStreaming(false); setStreamText(""); setFusionPhase("idle");
        },
        (err) => {
          patch([...next, { role: "assistant", content: `⚠ ${err}` }]);
          setStreaming(false); setStreamText(""); setFusionPhase("idle");
        },
      );
    } else {
      let full = "";
      await streamChat(model, buildSystem(), next,
        chunk => { full += chunk; setStreamText(full); },
        () => { patch([...next, { role: "assistant", content: full }]); setStreaming(false); setStreamText(""); },
        err  => { patch([...next, { role: "assistant", content: `⚠ ${err}` }]); setStreaming(false); setStreamText(""); },
      );
    }
  }, [draft, streaming, model, activeId, convos, useMemory, memories, sysPrompt, fusionMode, fusionModels]);

  const msgs = active?.messages ?? [];
  const canSend = !streaming && draft.trim() && (fusionMode ? fusionModels.length >= 2 : !!model);

  return (
    <div style={{ display: "flex", height: "100%", overflow: "hidden" }}>
      {/* Sidebar */}
      <aside style={{ width: 220, flexShrink: 0, display: "flex", flexDirection: "column", borderRight: "1px solid var(--line-soft)", background: "var(--ink-850)" }}>
        <div style={{ padding: "12px 10px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--line-soft)" }}>
          <span className="shead" style={{ padding: 0 }}>Chats</span>
          <button className="icon-btn" onClick={newConvo} style={{ width: 24, height: 24 }} title="New chat"><Plus size={13} /></button>
        </div>
        <div style={{ flex: 1, overflowY: "auto" }}>
          {convos.length === 0 && <p style={{ padding: "14px 12px", fontSize: 12, color: "var(--paper-faint)" }}>No conversations yet.</p>}
          {convos.map(c => (
            <div key={c.id} className={`chat-convo-row${c.id === activeId ? " active" : ""}`} onClick={() => setActiveId(c.id)}>
              <span className="chat-convo-title">{c.title}</span>
              <button className="chat-convo-del" onClick={e => delConvo(c.id, e)}><Trash2 size={11} /></button>
            </div>
          ))}
        </div>
        {/* Config */}
        <div style={{ borderTop: "1px solid var(--line-soft)", padding: 10 }}>
          <button className="chat-cfg-toggle" onClick={() => setShowCfg(s => !s)}>
            <Settings2 size={11} /> Config <ChevronDown size={10} style={{ marginLeft: "auto", transition: "transform 0.15s", transform: showCfg ? "rotate(180deg)" : "" }} />
          </button>
          {showCfg && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 7 }}>
              {/* Fusion toggle */}
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: fusionMode ? "var(--accent)" : "var(--paper-faint)", cursor: "pointer", fontWeight: fusionMode ? 600 : 400 }}>
                <input type="checkbox" checked={fusionMode} onChange={e => setFusionMode(e.target.checked)} />
                <Zap size={11} /> Fusion mode
              </label>

              {fusionMode ? (
                <div>
                  <div style={{ fontSize: 10, color: "var(--paper-faint)", marginBottom: 4 }}>
                    Select 2+ models to fuse ({fusionModels.length} selected)
                  </div>
                  <div style={{ maxHeight: 160, overflowY: "auto", display: "flex", flexDirection: "column", gap: 1 }}>
                    {groupModelsByProvider(models).map(({ provider, label, models: ms }) => (
                      <div key={provider}>
                        <div style={{ fontSize: 9, fontWeight: 700, color: "var(--paper-faint)", textTransform: "uppercase", letterSpacing: "0.06em", padding: "5px 0 2px" }}>{label}</div>
                        {ms.map(m => (
                          <label key={m.id} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10, color: fusionModels.includes(m.id) ? "var(--paper)" : "var(--paper-faint)", cursor: "pointer", padding: "2px 0 2px 4px" }}>
                            <input type="checkbox" checked={fusionModels.includes(m.id)} onChange={() => toggleFusionModel(m.id)} />
                            {m.label}
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                  {fusionModels.length < 2 && (
                    <div style={{ fontSize: 10, color: "var(--amber, #f59e0b)", marginTop: 4 }}>Select at least 2 models</div>
                  )}
                </div>
              ) : (
                <>
                  <label style={{ fontSize: 11, color: "var(--paper-faint)" }}>
                    Model
                    <select className="select sm" style={{ width: "100%", marginTop: 3 }} value={model} onChange={e => setModel(e.target.value)}>
                      {groupModelsByProvider(models).map(({ provider, label, models: ms }) => (
                        <optgroup key={provider} label={label}>
                          {ms.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <label style={{ fontSize: 11, color: "var(--paper-faint)" }}>
                    Agent persona
                    <select className="select sm" style={{ width: "100%", marginTop: 3 }} defaultValue=""
                      onChange={e => { const a = agents.find(x => x.id === e.target.value); setSysPrompt(a?.persona ?? ""); }}>
                      <option value="">— none —</option>
                      {agents.slice(0, 50).map(a => <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>)}
                    </select>
                  </label>
                </>
              )}

              <label style={{ fontSize: 11, color: "var(--paper-faint)" }}>
                System prompt
                <textarea className="text-in area" rows={3} style={{ marginTop: 3, fontSize: 11, resize: "vertical" }}
                  value={sysPrompt} onChange={e => setSysPrompt(e.target.value)} placeholder="Override system prompt…" />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--paper-faint)", cursor: "pointer" }}>
                <input type="checkbox" checked={useMemory} onChange={e => setUseMemory(e.target.checked)} />
                <Brain size={11} /> Inject memory ({memories.filter(m => m.scope === "global").length})
              </label>
            </div>
          )}
        </div>
      </aside>

      {/* Messages */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <div style={{ flex: 1, overflowY: "auto", padding: "28px 36px" }}>
          {msgs.length === 0 && !streaming && (
            <div className="view-empty" style={{ marginTop: 60 }}>
              <div className="glyph">💬</div>
              <h2>Start chatting</h2>
              <p>{fusionMode
                ? `Fusion mode active — ${fusionModels.length} model${fusionModels.length !== 1 ? "s" : ""} selected. All will answer in parallel and be synthesized into one response.`
                : "Chat with any configured model. Pick an agent persona, inject global memory, or write a custom system prompt."
              }</p>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`chat-msg chat-msg-${m.role}`}>
              {m.role === "user"
                ? <div className="chat-bubble">{m.content}</div>
                : <div className="chat-response"><Markdown text={m.content} /></div>}
            </div>
          ))}
          {streaming && (
            <div className="chat-msg chat-msg-assistant">
              {fusionPhase !== "idle" && (
                <div style={{ marginBottom: 10 }}>
                  {/* Per-model result chips */}
                  {fusionResults.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                      {fusionResults.map((r) => {
                        const label = models.find(m => m.id === r.model)?.label ?? r.model;
                        const isOpen = expandedModels.has(r.model);
                        return (
                          <div key={r.model} style={{ background: "var(--ink-800)", border: "1px solid var(--line-soft)", borderRadius: 6, overflow: "hidden", width: "100%" }}>
                            <button
                              onClick={() => setExpandedModels(prev => { const n = new Set(prev); isOpen ? n.delete(r.model) : n.add(r.model); return n; })}
                              style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", padding: "5px 10px", background: "none", border: "none", cursor: "pointer", color: "var(--paper-faint)", fontSize: 11 }}
                            >
                              <ChevronRight size={10} style={{ transition: "transform 0.15s", transform: isOpen ? "rotate(90deg)" : "" }} />
                              <Zap size={10} style={{ color: "var(--accent)" }} />
                              <span style={{ fontWeight: 600, color: "var(--paper)" }}>{label}</span>
                              <span style={{ marginLeft: "auto" }}>{(r.costUsd * 1000).toFixed(3)}m¢</span>
                            </button>
                            {isOpen && (
                              <div style={{ padding: "6px 12px 10px", borderTop: "1px solid var(--line-soft)", fontSize: 12 }}>
                                <Markdown text={r.text} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {/* Phase indicator */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--paper-faint)", fontSize: 12, marginBottom: 6 }}>
                    <Loader2 size={12} className="spin" />
                    {fusionPhase === "querying"
                      ? `Querying ${fusionModels.length} models…`
                      : `Synthesizing ${fusionResults.length} responses…`}
                  </div>
                </div>
              )}
              {streamText
                ? <><div style={{ borderLeft: "2px solid var(--accent)", paddingLeft: 10 }}><Markdown text={streamText} /></div><span className="caret" /></>
                : fusionPhase === "idle" && <span style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--paper-faint)", fontSize: 13 }}><Loader2 size={14} className="spin" /> Thinking…</span>}
            </div>
          )}
          <div ref={endRef} />
        </div>
        <div className="chat-input-bar">
          <textarea className="text-in area" rows={2} style={{ flex: 1, resize: "none" }}
            placeholder={fusionMode ? `Fusion: ${fusionModels.length} models selected… (⌘/Ctrl+Enter to send)` : "Message… (⌘/Ctrl+Enter to send)"}
            value={draft} disabled={streaming}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); send(); } }} />
          <button className="btn btn-primary" onClick={send} disabled={!canSend}>
            {streaming ? <Loader2 size={14} className="spin" /> : fusionMode ? <Zap size={14} /> : <Send size={14} />}
            {fusionMode ? "Fuse" : "Send"}
          </button>
        </div>
        {fusionMode
          ? <div style={{ padding: "4px 20px 10px", fontSize: 11, color: "var(--accent)" }}>
              <Zap size={10} style={{ display: "inline", marginRight: 4 }} />
              Fusion: {fusionModels.length >= 2 ? fusionModels.map(id => models.find(m => m.id === id)?.label ?? id).join(" + ") : "select 2+ models in Config"}
            </div>
          : model && <div style={{ padding: "4px 20px 10px", fontSize: 11, color: "var(--paper-faint)" }}>{models.find(m => m.id === model)?.label ?? model}</div>
        }
      </div>
    </div>
  );
}
