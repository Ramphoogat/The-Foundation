import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Check,
  ChevronRight,
  CircleStop,
  Copy,
  Download,
  ExternalLink,
  FileSearch,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  ResearchAgentPublic,
  ResearchAgentState,
  ResearchChart,
  ResearchReport,
  ResearchStreamEvent,
} from "@founder/shared";
import { api } from "../api";
import { streamResearch } from "../streamResearch";
import "./research.css";

type Phase = "idle" | "running" | "synthesizing" | "done" | "failed";

interface ResearchRun {
  id: string;
  query: string;
  phase: Phase;
  createdAt: number;
  report?: ResearchReport;
  error?: string;
  liveWeb?: boolean;
}

interface AgentRuntime {
  status: ResearchAgentState;
  message?: string;
  summary?: string;
  confidence?: number;
}

const LS_HISTORY = "founder.research.history.v2";
const CHART_COLORS = ["#e8b04b", "#5fe3a1", "#b69cff", "#66b8ff", "#ff7a6b", "#ef87db"];
const DIVISION_LABELS: Record<string, string> = {
  marketing: "Market intelligence",
  specialized: "Strategic intelligence",
  finance: "Financial intelligence",
  sales: "Buyer intelligence",
  academic: "Behavioral intelligence",
  product: "Trend intelligence",
  design: "User intelligence",
};

function loadHistory(): ResearchRun[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(LS_HISTORY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((run) => run?.report).slice(0, 12) : [];
  } catch {
    return [];
  }
}

function persistHistory(history: ResearchRun[]) {
  localStorage.setItem(LS_HISTORY, JSON.stringify(history.filter((run) => run.report).slice(0, 12)));
}

function reportAsMarkdown(report: ResearchReport): string {
  const metrics = report.keyMetrics.map((metric) => `- **${metric.label}:** ${metric.value}${metric.context ? ` - ${metric.context}` : ""}`).join("\n");
  const findings = report.findings.map((finding) => `## ${finding.title}\n${finding.summary}\n\n${finding.evidence.map((item) => `- ${item}`).join("\n")}`).join("\n\n");
  const recommendations = report.recommendations.map((item) => `- **${item.title} (${item.priority}):** ${item.detail}`).join("\n");
  const sources = report.sources.map((source) => `- [${source.title}](${source.url})${source.publisher ? ` - ${source.publisher}` : ""}`).join("\n");
  return `# ${report.title}\n\n${report.executiveSummary}\n\n## Key metrics\n${metrics}\n\n${findings}\n\n## Recommendations\n${recommendations}\n\n## Sources\n${sources}\n\n## Methodology\n${report.methodology}`;
}

export function ResearchView({ onOpenRoster }: { onOpenRoster?: () => void }) {
  const [query, setQuery] = useState("");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<Array<{ id: string; label: string }>>([]);
  const [agents, setAgents] = useState<ResearchAgentPublic[]>([]);
  const [run, setRun] = useState<ResearchRun | null>(null);
  const [history, setHistory] = useState<ResearchRun[]>(loadHistory);
  const [agentStates, setAgentStates] = useState<Record<string, AgentRuntime>>({});
  const [activity, setActivity] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const activityRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([api.settings(), api.researchAgents()]).then(([bundle, researchAgents]) => {
      setModels(bundle.models);
      setModel(bundle.settings.defaultModel);
      setAgents(researchAgents);
    }).catch(() => {});
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    activityRef.current?.scrollTo({ top: activityRef.current.scrollHeight, behavior: "smooth" });
  }, [activity]);

  const groups = useMemo(() => {
    const grouped = new Map<string, ResearchAgentPublic[]>();
    agents.forEach((agent) => grouped.set(agent.division, [...(grouped.get(agent.division) ?? []), agent]));
    return [...grouped.entries()];
  }, [agents]);

  const saveCompletedRun = (completed: ResearchRun) => {
    setHistory((current) => {
      const next = [completed, ...current.filter((item) => item.id !== completed.id)].slice(0, 12);
      persistHistory(next);
      return next;
    });
  };

  const handleEvent = (event: ResearchStreamEvent) => {
    if (event.type === "started") {
      setRun((current) => current ? { ...current, liveWeb: event.liveWeb } : current);
      setActivity([event.liveWeb
        ? "Live web research is enabled. Specialists are gathering current evidence."
        : "Live web search is off. Specialists will mark assumptions and use available knowledge."]);
      return;
    }
    if (event.type === "agent.status") {
      setAgentStates((current) => ({
        ...current,
        [event.agentId]: { ...current[event.agentId], status: event.status, message: event.message },
      }));
      setActivity((current) => [...current, event.message]);
      return;
    }
    if (event.type === "agent.result") {
      setAgentStates((current) => ({
        ...current,
        [event.agentId]: { ...current[event.agentId], summary: event.summary, confidence: event.confidence },
      }));
      return;
    }
    if (event.type === "synthesis.status") {
      setRun((current) => current ? { ...current, phase: "synthesizing" } : current);
      setActivity((current) => [...current, event.message]);
      return;
    }
    if (event.type === "complete") {
      setRun((current) => {
        if (!current) return current;
        const completed = { ...current, phase: "done" as const, report: event.report };
        saveCompletedRun(completed);
        return completed;
      });
      return;
    }
    if (event.type === "error") throw new Error(event.error);
  };

  const start = async () => {
    const trimmed = query.trim();
    if (!trimmed || !model || agents.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const nextRun: ResearchRun = { id: `${Date.now()}`, query: trimmed, phase: "running", createdAt: Date.now() };
    setRun(nextRun);
    setCopied(false);
    setActivity([]);
    setAgentStates(Object.fromEntries(agents.map((agent) => [agent.id, { status: "queued" as const }])));
    setQuery("");
    try {
      await streamResearch(trimmed, model, handleEvent, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : "Research failed.";
      setRun((current) => current ? { ...current, phase: "failed", error: message } : current);
      setActivity((current) => [...current, message]);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRun((current) => current ? { ...current, phase: "failed", error: "Research stopped before synthesis." } : current);
    setActivity((current) => [...current, "Research stopped."]);
  };

  const reset = () => {
    setRun(null);
    setAgentStates({});
    setActivity([]);
    setCopied(false);
  };

  const downloadReport = () => {
    if (!run?.report) return;
    const blob = new Blob([reportAsMarkdown(run.report)], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${run.report.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "research-report"}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const copyReport = async () => {
    if (!run?.report) return;
    await navigator.clipboard.writeText(reportAsMarkdown(run.report));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const active = run?.phase === "running" || run?.phase === "synthesizing";
  const doneCount = Object.values(agentStates).filter((state) => state.status === "done" || state.status === "failed").length;

  return (
    <div className="research-shell">
      <aside className="research-history">
        <div className="research-history-head">
          <span>Research archive</span>
          <button className="research-icon-btn" type="button" onClick={reset} title="New research"><RefreshCw size={13} /></button>
        </div>
        {history.length === 0 && <p className="research-history-empty">Completed reports will appear here.</p>}
        {history.map((item) => (
          <button key={item.id} type="button" className={`research-history-item${run?.id === item.id ? " active" : ""}`} onClick={() => { setRun(item); setAgentStates({}); setActivity([]); }}>
            <span>{item.query}</span>
            <small>{new Date(item.createdAt).toLocaleDateString()}</small>
            <ChevronRight size={12} />
          </button>
        ))}
      </aside>

      <main className="research-main">
        <section className="research-composer">
          <div className="research-composer-copy">
            <span className="research-kicker"><Sparkles size={12} /> Specialist research council</span>
            <h1>What should the council investigate?</h1>
          </div>
          <textarea
            className="research-query"
            rows={3}
            placeholder="Ask a precise research question, define the market or audience, and mention the decision this report should support."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void start();
              }
            }}
            disabled={active}
          />
          <div className="research-composer-actions">
            <select className="select sm" value={model} onChange={(event) => setModel(event.target.value)} disabled={active}>
              {models.map((item, index) => <option key={`${item.id}-${index}`} value={item.id}>{item.label}</option>)}
            </select>
            {active ? (
              <button className="btn btn-danger" type="button" onClick={stop}><CircleStop size={14} /> Stop</button>
            ) : (
              <button className="btn btn-primary" type="button" onClick={() => void start()} disabled={!query.trim() || !model || agents.length === 0}>
                <Search size={14} /> Launch research
              </button>
            )}
          </div>
        </section>

        <div className="research-scroll">
          {!run && <ResearchCouncil groups={groups} onOpenRoster={onOpenRoster} />}

          {run && active && (
            <section className="research-live">
              <div className="research-run-head">
                <div>
                  <span className="research-kicker"><Loader2 size={12} className="spin" /> {run.phase === "synthesizing" ? "Cross-checking and visualizing" : "Council in session"}</span>
                  <h2>{run.query}</h2>
                </div>
                <div className="research-progress-number">{doneCount}<span>/{agents.length}</span></div>
              </div>
              <div className="research-progress"><span style={{ width: `${agents.length ? (doneCount / agents.length) * 100 : 0}%` }} /></div>
              {!run.liveWeb && (
                <div className="research-web-note"><AlertTriangle size={14} /> Live web search is not enabled. The report will distinguish directional analysis from linked evidence.</div>
              )}
              <div className="research-agent-grid research-agent-grid-live">
                {agents.map((agent) => <AgentCard key={agent.id} agent={agent} runtime={agentStates[agent.id]} />)}
              </div>
              <div className="research-activity" ref={activityRef}>
                <div className="research-section-label">Live activity</div>
                {activity.length === 0 ? <p>Assembling the council...</p> : activity.map((message, index) => <p key={`${message}-${index}`}>{message}</p>)}
              </div>
            </section>
          )}

          {run?.phase === "failed" && (
            <section className="research-error">
              <ShieldAlert size={30} />
              <h2>Research paused</h2>
              <p>{run.error ?? "The council could not complete this report."}</p>
              <button className="btn btn-ghost" type="button" onClick={reset}>Start a new report</button>
            </section>
          )}

          {run?.phase === "done" && run.report && (
            <ResearchReportView report={run.report} agents={agents} onCopy={() => void copyReport()} onDownload={downloadReport} copied={copied} />
          )}
        </div>
      </main>
    </div>
  );
}

function ResearchCouncil({ groups, onOpenRoster }: { groups: Array<[string, ResearchAgentPublic[]]>; onOpenRoster?: () => void }) {
  return (
    <section className="research-council">
      <div className="research-hero">
        <div className="research-hero-icon"><FileSearch size={28} /></div>
        <span className="research-kicker">Ten specialists. One evidence-backed answer.</span>
        <h2>Full-spectrum research, visibly assembled</h2>
        <p>Each specialist investigates through a distinct lens. Their evidence is cross-checked and synthesized into one decision-ready visual report.</p>
        <div className="research-method-strip">
          <span><strong>01</strong> Scope</span><ChevronRight size={13} />
          <span><strong>02</strong> Investigate</span><ChevronRight size={13} />
          <span><strong>03</strong> Cross-check</span><ChevronRight size={13} />
          <span><strong>04</strong> Visualize</span>
        </div>
      </div>
      {groups.map(([division, divisionAgents]) => (
        <div className="research-division" key={division}>
          <div className="research-division-title" style={{ color: divisionAgents[0]?.color }}>
            <span style={{ background: divisionAgents[0]?.color }} />
            {DIVISION_LABELS[division] ?? division} <small>{divisionAgents.length}</small>
          </div>
          <div className="research-agent-grid">
            {divisionAgents.map((agent) => <AgentCard key={agent.id} agent={agent} />)}
          </div>
        </div>
      ))}
      {onOpenRoster && (
        <div className="research-roster-hint">
          <Users size={13} />
          <span>Want to see persona documents, edit agents, or check tool assignments?</span>
          <button type="button" className="research-roster-link" onClick={onOpenRoster}>
            View the full roster <ChevronRight size={12} />
          </button>
        </div>
      )}
    </section>
  );
}

function AgentCard({ agent, runtime }: { agent: ResearchAgentPublic; runtime?: AgentRuntime }) {
  const status = runtime?.status ?? "queued";
  return (
    <article className={`research-agent-card status-${status}`}>
      <div className="research-agent-avatar" style={{ background: `color-mix(in srgb, ${agent.color} 14%, var(--ink-800))`, color: agent.color }}>{agent.emoji}</div>
      <div className="research-agent-copy">
        <div className="research-agent-name-row">
          <h3>{agent.name}</h3>
          {runtime && <span className={`research-agent-status ${status}`}>{status === "working" ? <Loader2 size={11} className="spin" /> : status === "done" ? <Check size={11} /> : status}</span>}
        </div>
        <p>{runtime?.summary || agent.lens}</p>
        {runtime?.confidence !== undefined && <div className="research-confidence"><span style={{ width: `${runtime.confidence}%` }} /><small>{runtime.confidence}% confidence</small></div>}
      </div>
    </article>
  );
}

function ResearchReportView({ report, agents, onCopy, onDownload, copied }: {
  report: ResearchReport;
  agents: ResearchAgentPublic[];
  onCopy: () => void;
  onDownload: () => void;
  copied: boolean;
}) {
  const agentMap = new Map(agents.map((agent) => [agent.id, agent]));
  return (
    <article className="research-report">
      <header className="research-report-head">
        <div>
          <span className="research-kicker"><BookOpen size={12} /> Council report</span>
          <h2>{report.title}</h2>
          <div className="research-report-meta"><Users size={13} /> 10 specialists <span /> <Target size={13} /> {report.confidence}% confidence <span /> {report.sources.length} linked sources</div>
        </div>
        <div className="research-report-actions">
          <button type="button" className="btn btn-ghost sm" onClick={onCopy}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}</button>
          <button type="button" className="btn btn-primary sm" onClick={onDownload}><Download size={13} /> Export</button>
        </div>
      </header>

      <section className="research-executive">
        <div className="research-section-label">Executive synthesis</div>
        <p>{report.executiveSummary}</p>
      </section>

      {report.keyMetrics.length > 0 && (
        <section>
          <div className="research-section-label">Signals at a glance</div>
          <div className="research-metrics">
            {report.keyMetrics.map((metric, index) => (
              <div className="research-metric" key={`${metric.label}-${index}`}>
                <div className="research-metric-label">{metric.label}</div>
                <strong>{metric.value}</strong>
                <p>{metric.context}</p>
                {metric.trend === "up" && <TrendingUp className="metric-trend up" size={16} />}
                {metric.trend === "down" && <TrendingDown className="metric-trend down" size={16} />}
              </div>
            ))}
          </div>
        </section>
      )}

      {report.charts.length > 0 && (
        <section>
          <div className="research-section-label"><BarChart3 size={13} /> Evidence visualization</div>
          <div className="research-charts">
            {report.charts.map((chart, index) => <ReportChart key={`${chart.title}-${index}`} chart={chart} />)}
          </div>
        </section>
      )}

      {report.findings.length > 0 && (
        <section>
          <div className="research-section-label">Key findings</div>
          <div className="research-findings">
            {report.findings.map((finding, index) => (
              <article className="research-finding" key={`${finding.title}-${index}`}>
                <div className="research-finding-number">{String(index + 1).padStart(2, "0")}</div>
                <div>
                  <div className="research-finding-title"><h3>{finding.title}</h3><span>{finding.confidence}%</span></div>
                  <p>{finding.summary}</p>
                  {finding.evidence.length > 0 && <ul>{finding.evidence.map((evidence, evidenceIndex) => <li key={evidenceIndex}>{evidence}</li>)}</ul>}
                  <div className="research-finding-agents">
                    {finding.agentIds.flatMap((id) => {
                      const agent = agentMap.get(id);
                      return agent ? [<span key={id}>{agent.emoji} {agent.name}</span>] : [];
                    })}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {report.comparisons.map((comparison, index) => (
        <section key={`${comparison.title}-${index}`}>
          <div className="research-section-label">{comparison.title}</div>
          <div className="research-table-wrap">
            <table className="research-table">
              <thead><tr>{comparison.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
              <tbody>{comparison.rows.map((row, rowIndex) => <tr key={rowIndex}>{comparison.columns.map((_, cellIndex) => <td key={cellIndex}>{row[cellIndex] ?? "-"}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      ))}

      <div className="research-report-two-col">
        <section>
          <div className="research-section-label"><Target size={13} /> Recommended actions</div>
          <div className="research-action-list">
            {report.recommendations.map((item, index) => (
              <div className="research-action" key={`${item.title}-${index}`}><span className={`priority-${item.priority}`}>{item.priority}</span><div><h3>{item.title}</h3><p>{item.detail}</p></div></div>
            ))}
          </div>
        </section>
        <section>
          <div className="research-section-label"><ShieldAlert size={13} /> Risks and unknowns</div>
          <div className="research-action-list">
            {report.risks.map((item, index) => (
              <div className="research-action" key={`${item.title}-${index}`}><span className={`severity-${item.severity}`}>{item.severity}</span><div><h3>{item.title}</h3><p>{item.detail}</p></div></div>
            ))}
          </div>
        </section>
      </div>

      <section>
        <div className="research-section-label">Sources</div>
        {report.sources.length > 0 ? (
          <div className="research-sources">
            {report.sources.map((source, index) => (
              <a key={`${source.url}-${index}`} href={source.url} target="_blank" rel="noreferrer">
                <span>{String(index + 1).padStart(2, "0")}</span><div><strong>{source.title}</strong><small>{source.publisher || new URL(source.url).hostname}{source.publishedAt ? ` - ${source.publishedAt}` : ""}</small></div><ExternalLink size={13} />
              </a>
            ))}
          </div>
        ) : <p className="research-no-sources">No verified source links were available. Treat unlinked claims as directional.</p>}
      </section>

      <footer className="research-methodology"><strong>Methodology</strong><p>{report.methodology}</p></footer>
    </article>
  );
}

function ReportChart({ chart }: { chart: ResearchChart }) {
  if (chart.type === "donut") {
    return (
      <div className="research-chart-card">
        <h3>{chart.title}</h3>
        <div className="research-chart-canvas">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart><Pie data={chart.data} dataKey="value" nameKey="label" innerRadius="52%" outerRadius="78%" paddingAngle={2}>{chart.data.map((_, index) => <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}</Pie><Tooltip contentStyle={{ background: "#13161c", border: "1px solid #2c3240", borderRadius: 8 }} /></PieChart>
          </ResponsiveContainer>
        </div>
        <div className="research-chart-legend">{chart.data.map((item, index) => <span key={item.label}><i style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />{item.label}: {item.value}</span>)}</div>
      </div>
    );
  }
  return (
    <div className="research-chart-card">
      <h3>{chart.title}</h3>
      <div className="research-chart-canvas">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chart.data} margin={{ top: 8, right: 8, left: -18, bottom: 36 }}><CartesianGrid stroke="#1e232c" vertical={false} /><XAxis dataKey="label" stroke="#5d636e" fontSize={10} angle={-20} textAnchor="end" interval={0} /><YAxis stroke="#5d636e" fontSize={10} /><Tooltip cursor={{ fill: "rgba(232,176,75,.05)" }} contentStyle={{ background: "#13161c", border: "1px solid #2c3240", borderRadius: 8 }} /><Bar dataKey="value" fill="#e8b04b" radius={[5, 5, 0, 0]} /></BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
