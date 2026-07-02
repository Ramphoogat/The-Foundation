import { useCallback, useEffect, useRef, useState } from "react";
import { Play, RotateCcw, ChevronDown } from "lucide-react";
import type { Agent, DebateParticipant, DebateStreamEvent } from "@founder/shared";
import { api } from "../api";
import "./gatekeeper-debate.css";

interface Argument {
  agentId: string;
  text: string;
  streaming: boolean;
}

interface RoundData {
  round: number;
  total: number;
  args: Argument[];
}

interface DebateState {
  question: string;
  participants: DebateParticipant[];
  rounds: RoundData[];
  synthesis: string;
  synthStreaming: boolean;
  done: boolean;
  error: string | null;
}

function ParticipantCard({ p, args }: { p: DebateParticipant; args: Argument[] }) {
  const latest = [...args].reverse().find(a => a.agentId === p.id);
  return (
    <div className="debate-participant-card" style={{ borderColor: p.color }}>
      <div className="debate-participant-header">
        <span className="debate-participant-emoji">{p.emoji}</span>
        <div>
          <div className="debate-participant-name">{p.name}</div>
          <div className="debate-participant-division">{p.division}</div>
        </div>
      </div>
      {latest && (
        <div className={`debate-participant-text ${latest.streaming ? "streaming" : ""}`}>
          {latest.text || <span className="debate-thinking">thinking…</span>}
        </div>
      )}
    </div>
  );
}

function RoundAccordion({ rd, participants, defaultOpen }: { rd: RoundData; participants: DebateParticipant[]; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="debate-round">
      <button className="debate-round-header" onClick={() => setOpen(v => !v)}>
        <span>Round {rd.round} of {rd.total}</span>
        <ChevronDown size={14} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
      </button>
      {open && (
        <div className="debate-round-grid">
          {participants.map(p => (
            <ParticipantCard key={p.id} p={p} args={rd.args} />
          ))}
        </div>
      )}
    </div>
  );
}

export function DebateView() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [question, setQuestion] = useState("");
  const [rounds, setRounds] = useState(2);
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [debate, setDebate] = useState<DebateState | null>(null);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    api.agents().then(setAgents).catch(() => {});
    api.settings().then(b => {
      const ids = b.models.map(m => m.id);
      setModels(ids);
      setModel(b.settings.defaultModel);
    }).catch(() => {});
  }, []);

  const toggleAgent = useCallback((id: string) => {
    setSelectedAgentIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id],
    );
  }, []);

  const start = useCallback(async () => {
    if (!question.trim()) return;
    abortRef.current?.abort();
    setRunning(true);
    setDebate(null);

    let state: DebateState = {
      question: question.trim(),
      participants: [],
      rounds: [],
      synthesis: "",
      synthStreaming: false,
      done: false,
      error: null,
    };
    setDebate({ ...state });

    try {
      await api.debate(
        {
          question: question.trim(),
          agentIds: selectedAgentIds.length >= 2 ? selectedAgentIds : undefined,
          rounds,
          model: model || undefined,
        },
        (ev: DebateStreamEvent) => {
          if (ev.type === "debate.started") {
            state = { ...state, participants: ev.participants };
          } else if (ev.type === "round.start") {
            state = {
              ...state,
              rounds: [...state.rounds, { round: ev.round, total: ev.total, args: [] }],
            };
          } else if (ev.type === "argument.start") {
            const lastRound = state.rounds[state.rounds.length - 1];
            if (lastRound) {
              const newRound = { ...lastRound, args: [...lastRound.args, { agentId: ev.agentId, text: "", streaming: true }] };
              state = { ...state, rounds: [...state.rounds.slice(0, -1), newRound] };
            }
          } else if (ev.type === "argument.delta") {
            const lastRound = state.rounds[state.rounds.length - 1];
            if (lastRound) {
              const argIdx = lastRound.args.findIndex(a => a.agentId === ev.agentId && a.streaming);
              if (argIdx >= 0) {
                const args = [...lastRound.args];
                args[argIdx] = { ...args[argIdx], text: args[argIdx].text + ev.chunk };
                state = { ...state, rounds: [...state.rounds.slice(0, -1), { ...lastRound, args }] };
              }
            }
          } else if (ev.type === "argument.done") {
            const lastRound = state.rounds[state.rounds.length - 1];
            if (lastRound) {
              const args = lastRound.args.map(a =>
                a.agentId === ev.agentId && a.streaming ? { ...a, text: ev.text, streaming: false } : a,
              );
              state = { ...state, rounds: [...state.rounds.slice(0, -1), { ...lastRound, args }] };
            }
          } else if (ev.type === "synthesis.start") {
            state = { ...state, synthStreaming: true };
          } else if (ev.type === "synthesis.delta") {
            state = { ...state, synthesis: state.synthesis + ev.chunk };
          } else if (ev.type === "synthesis.done") {
            state = { ...state, synthesis: ev.text, synthStreaming: false };
          } else if (ev.type === "debate.complete") {
            state = { ...state, done: true };
          } else if (ev.type === "error") {
            state = { ...state, error: ev.error };
          }
          setDebate({ ...state });
        },
      );
    } catch (e: any) {
      setDebate(prev => prev ? { ...prev, error: e?.message ?? "Stream failed" } : null);
    } finally {
      setRunning(false);
    }
  }, [question, selectedAgentIds, rounds, model]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setDebate(null);
    setRunning(false);
  }, []);

  return (
    <div className="debate-view">
      {/* Config panel */}
      <div className="debate-config">
        <h2 className="debate-title">Multi-Agent Debate</h2>
        <p className="debate-subtitle">Agents argue a question in structured rounds — a moderator synthesizes the consensus.</p>

        <div className="debate-field">
          <label className="debate-label">Question</label>
          <textarea
            className="debate-question-input"
            placeholder="e.g. Should we launch the product in Q3 or wait for Q1?"
            value={question}
            onChange={e => setQuestion(e.target.value)}
            rows={3}
            disabled={running}
          />
        </div>

        <div className="debate-row">
          <div className="debate-field debate-field-sm">
            <label className="debate-label">Rounds</label>
            <div className="debate-slider-row">
              <input
                type="range"
                min={1}
                max={3}
                value={rounds}
                onChange={e => setRounds(+e.target.value)}
                disabled={running}
                className="debate-slider"
              />
              <span className="debate-slider-val">{rounds}</span>
            </div>
          </div>

          <div className="debate-field debate-field-sm">
            <label className="debate-label">Model</label>
            <select
              className="debate-select"
              value={model}
              onChange={e => setModel(e.target.value)}
              disabled={running}
            >
              <option value="">Default</option>
              {models.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>

        <div className="debate-field">
          <label className="debate-label">Participants <span className="debate-label-hint">(pick 2–6, or leave empty for auto-select)</span></label>
          <div className="debate-agent-grid">
            {agents.map(a => (
              <button
                key={a.id}
                className={`debate-agent-chip ${selectedAgentIds.includes(a.id) ? "selected" : ""}`}
                onClick={() => toggleAgent(a.id)}
                disabled={running}
                style={selectedAgentIds.includes(a.id) ? { borderColor: a.color, background: `${a.color}22` } : undefined}
              >
                <span>{a.emoji}</span>
                <span>{a.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="debate-actions">
          {!running && !debate && (
            <button className="btn btn-primary" onClick={start} disabled={!question.trim()}>
              <Play size={14} /> Start Debate
            </button>
          )}
          {(running || debate) && (
            <button className="btn btn-ghost" onClick={reset}>
              <RotateCcw size={14} /> Reset
            </button>
          )}
        </div>
      </div>

      {/* Debate output */}
      {debate && (
        <div className="debate-output">
          {debate.error && <div className="debate-error">{debate.error}</div>}

          {debate.rounds.map((rd, i) => (
            <RoundAccordion
              key={rd.round}
              rd={rd}
              participants={debate.participants}
              defaultOpen={i === debate.rounds.length - 1}
            />
          ))}

          {(debate.synthesis || debate.synthStreaming) && (
            <div className="debate-synthesis">
              <div className="debate-synthesis-header">Moderator Synthesis</div>
              <div className={`debate-synthesis-body ${debate.synthStreaming ? "streaming" : ""}`}>
                {debate.synthesis || <span className="debate-thinking">synthesizing…</span>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
