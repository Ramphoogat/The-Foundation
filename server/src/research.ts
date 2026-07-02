import type {
  Agent,
  ResearchAgentPublic,
  ResearchChart,
  ResearchFinding,
  ResearchReport,
  ResearchSource,
  ResearchStreamEvent,
} from "@founder/shared";
import { dbo } from "./db.js";
import { getAgent } from "./agents/registry.js";
import { chat } from "./providers/engine.js";
import { getSettings } from "./settings.js";
import { TOOL_DEFS, type ToolDef } from "./tools/index.js";

export const RESEARCH_AGENT_LENSES: Record<string, string> = {
  "marketing-baidu-seo-specialist": "Search demand, discoverability, Chinese-market signals, and competitive visibility",
  "marketing-x-twitter-intelligence-analyst": "Live conversation signals, audience sentiment, narratives, and emerging risks",
  "specialized-cultural-intelligence-strategist": "Cultural context, inclusion, regional differences, and adoption barriers",
  "grant-writer": "Institutional evidence, public-interest framing, funding signals, and proof quality",
  "specialized-pricing-analyst": "Pricing, willingness to pay, unit economics, value capture, and market benchmarks",
  "finance-investment-researcher": "Market structure, company evidence, financial implications, and downside risk",
  "sales-outbound-strategist": "Buyer intent, segments, objections, purchase triggers, and go-to-market signals",
  "academic-psychologist": "Behavioral drivers, cognitive biases, motivations, and evidence quality",
  "product-trend-researcher": "Emerging trends, adoption curves, adjacent innovation, and future scenarios",
  "design-ux-researcher": "User needs, workflow friction, accessibility, usability, and unmet demand",
};

const RESEARCH_AGENT_IDS = Object.keys(RESEARCH_AGENT_LENSES);

interface SpecialistResult {
  agentId: string;
  agentName: string;
  summary: string;
  findings: Array<{ title: string; detail: string; evidence?: string }>;
  metrics: Array<{ label: string; value: string; numericValue?: number; unit?: string }>;
  sources: ResearchSource[];
  risks: string[];
  recommendations: string[];
  confidence: number;
}

function parseJson<T>(text: string): T | null {
  const unfenced = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(unfenced.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

function clampConfidence(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(100, Math.round(number))) : 50;
}

function safeUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function normalizeSpecialist(agent: Agent, raw: Partial<SpecialistResult> | null, fallbackText: string): SpecialistResult {
  const sources = Array.isArray(raw?.sources)
    ? raw.sources.flatMap((source) => {
        const url = safeUrl(source?.url);
        return url ? [{
          title: String(source?.title || url),
          url,
          publisher: source?.publisher ? String(source.publisher) : undefined,
          publishedAt: source?.publishedAt ? String(source.publishedAt) : undefined,
        }] : [];
      })
    : [];
  return {
    agentId: agent.id,
    agentName: agent.name,
    summary: String(raw?.summary || fallbackText || "No specialist summary returned.").slice(0, 2400),
    findings: Array.isArray(raw?.findings)
      ? raw.findings.slice(0, 6).map((item) => ({
          title: String(item?.title || "Finding"),
          detail: String(item?.detail || ""),
          evidence: item?.evidence ? String(item.evidence) : undefined,
        }))
      : [],
    metrics: Array.isArray(raw?.metrics)
      ? raw.metrics.slice(0, 6).map((metric) => ({
          label: String(metric?.label || "Metric"),
          value: String(metric?.value || "N/A"),
          numericValue: typeof metric?.numericValue === "number" ? metric.numericValue : undefined,
          unit: metric?.unit ? String(metric.unit) : undefined,
        }))
      : [],
    sources,
    risks: Array.isArray(raw?.risks) ? raw.risks.slice(0, 5).map(String) : [],
    recommendations: Array.isArray(raw?.recommendations) ? raw.recommendations.slice(0, 5).map(String) : [],
    confidence: clampConfidence(raw?.confidence),
  };
}

function publicAgent(agent: Agent): ResearchAgentPublic {
  return {
    id: agent.id,
    name: agent.name,
    division: agent.division,
    description: agent.description,
    color: agent.color,
    emoji: agent.emoji,
    lens: RESEARCH_AGENT_LENSES[agent.id],
  };
}

export function researchAgents(): ResearchAgentPublic[] {
  return RESEARCH_AGENT_IDS.flatMap((id) => {
    const agent = getAgent(id);
    return agent ? [publicAgent(agent)] : [];
  });
}

function researchTools(): { tools: ToolDef[]; liveWeb: boolean } {
  const settings = getSettings();
  if (!settings.toolsEnabled) return { tools: [], liveWeb: false };
  const tools: ToolDef[] = [];
  if (settings.webSearchEnabled && dbo.hasToolKey("brave-search")) tools.push(TOOL_DEFS.web_search);
  if (settings.webFetchEnabled) tools.push(TOOL_DEFS.web_fetch);
  if (settings.firecrawlEnabled && dbo.hasToolKey("firecrawl")) tools.push(TOOL_DEFS.firecrawl_scrape);
  return { tools, liveWeb: tools.some((tool) => tool.name === "web_search") };
}

async function mapConcurrent<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]);
    }
  }));
  return results;
}

async function runSpecialist(
  agent: Agent,
  query: string,
  model: string,
  tools: ToolDef[],
): Promise<SpecialistResult> {
  const liveWebInstruction = tools.some((tool) => tool.name === "web_search")
    ? "Use web_search and web_fetch to verify current claims. Cite only URLs you actually inspected."
    : "Live web search is unavailable. Clearly separate established knowledge from assumptions and do not invent URLs.";
  const response = await chat({
    model,
    system: `${agent.persona}\n\nYou are one member of a fixed research council. Focus only on your assigned lens: ${RESEARCH_AGENT_LENSES[agent.id]}. ${liveWebInstruction} Return strict JSON with no markdown.`,
    user: `RESEARCH QUESTION:\n${query}\n\nReturn this JSON shape:\n{"summary":"concise specialist synthesis","findings":[{"title":"","detail":"","evidence":"specific evidence or limitation"}],"metrics":[{"label":"","value":"human-readable","numericValue":0,"unit":"optional"}],"sources":[{"title":"","url":"https://...","publisher":"","publishedAt":"optional"}],"risks":[""],"recommendations":[""],"confidence":0}\nConfidence is 0-100. Omit numericValue when a defensible number is unavailable. Never fabricate a source.`,
    maxTokens: 1700,
    tools: tools.length ? tools : undefined,
  });
  return normalizeSpecialist(agent, parseJson<SpecialistResult>(response.text), response.text);
}

function fallbackReport(query: string, results: SpecialistResult[]): ResearchReport {
  const confidence = results.length
    ? Math.round(results.reduce((sum, result) => sum + result.confidence, 0) / results.length)
    : 0;
  const sources = [...new Map(results.flatMap((result) => result.sources).map((source) => [source.url, source])).values()];
  const findings: ResearchFinding[] = results.map((result) => ({
    title: result.agentName,
    summary: result.summary,
    evidence: result.findings.flatMap((finding) => finding.evidence ? [finding.evidence] : []).slice(0, 4),
    agentIds: [result.agentId],
    confidence: result.confidence,
  }));
  const charts: ResearchChart[] = [{
    title: "Specialist confidence",
    type: "bar",
    data: results.map((result) => ({ label: result.agentName, value: result.confidence })),
  }];
  return {
    title: `Research report: ${query}`,
    executiveSummary: results.map((result) => result.summary).join(" ").slice(0, 3200),
    confidence,
    keyMetrics: [
      { label: "Specialists", value: String(results.length), context: "Fixed research council" },
      { label: "Verified sources", value: String(sources.length), context: "Unique linked sources" },
      { label: "Confidence", value: `${confidence}%`, context: "Average specialist confidence" },
    ],
    charts,
    findings,
    comparisons: [],
    recommendations: results.flatMap((result) => result.recommendations.map((detail) => ({ title: result.agentName, detail, priority: "medium" as const }))).slice(0, 12),
    risks: results.flatMap((result) => result.risks.map((detail) => ({ title: result.agentName, detail, severity: "medium" as const }))).slice(0, 10),
    sources,
    methodology: "Ten fixed research specialists independently examined the question through market, cultural, financial, sales, behavioral, trend, and UX lenses. Their outputs were normalized and merged; claims without linked evidence should be treated as directional.",
    completedAt: Date.now(),
  };
}

function normalizeReport(query: string, raw: Partial<ResearchReport> | null, fallback: ResearchReport): ResearchReport {
  if (!raw) return fallback;
  const sources = Array.isArray(raw.sources)
    ? raw.sources.flatMap((source) => {
        const url = safeUrl(source?.url);
        return url ? [{ ...source, title: String(source?.title || url), url }] : [];
      })
    : fallback.sources;
  const charts: ResearchChart[] = Array.isArray(raw.charts)
    ? raw.charts.slice(0, 4).map((chart) => ({
        title: String(chart?.title || "Chart"),
        type: (chart?.type === "donut" ? "donut" : "bar") as ResearchChart["type"],
        data: Array.isArray(chart?.data)
          ? chart.data.slice(0, 12).flatMap((item) => {
              const value = Number(item?.value);
              return Number.isFinite(value) ? [{ label: String(item?.label || "Value"), value }] : [];
            })
          : [],
      })).filter((chart) => chart.data.length > 0)
    : fallback.charts;
  return {
    title: String(raw.title || fallback.title || `Research report: ${query}`),
    executiveSummary: String(raw.executiveSummary || fallback.executiveSummary),
    confidence: clampConfidence(raw.confidence),
    keyMetrics: Array.isArray(raw.keyMetrics) ? raw.keyMetrics.slice(0, 8).map((metric) => ({
      label: String(metric?.label || "Metric"),
      value: String(metric?.value || "N/A"),
      context: metric?.context ? String(metric.context) : undefined,
      trend: metric?.trend === "up" || metric?.trend === "down" ? metric.trend : "flat",
    })) : fallback.keyMetrics,
    charts: charts.length ? charts : fallback.charts,
    findings: Array.isArray(raw.findings) ? raw.findings.slice(0, 12).map((finding) => ({
      title: String(finding?.title || "Finding"),
      summary: String(finding?.summary || ""),
      evidence: Array.isArray(finding?.evidence) ? finding.evidence.slice(0, 6).map(String) : [],
      agentIds: Array.isArray(finding?.agentIds) ? finding.agentIds.filter((id) => RESEARCH_AGENT_IDS.includes(id)).map(String) : [],
      confidence: clampConfidence(finding?.confidence),
    })) : fallback.findings,
    comparisons: Array.isArray(raw.comparisons) ? raw.comparisons.slice(0, 4).map((comparison) => ({
      title: String(comparison?.title || "Comparison"),
      columns: Array.isArray(comparison?.columns) ? comparison.columns.slice(0, 8).map(String) : [],
      rows: Array.isArray(comparison?.rows) ? comparison.rows.slice(0, 20).map((row) => Array.isArray(row) ? row.slice(0, 8).map(String) : []) : [],
    })).filter((comparison) => comparison.columns.length > 0) : fallback.comparisons,
    recommendations: Array.isArray(raw.recommendations) ? raw.recommendations.slice(0, 12).map((item) => ({
      title: String(item?.title || "Recommendation"),
      detail: String(item?.detail || ""),
      priority: item?.priority === "high" || item?.priority === "low" ? item.priority : "medium",
    })) : fallback.recommendations,
    risks: Array.isArray(raw.risks) ? raw.risks.slice(0, 10).map((item) => ({
      title: String(item?.title || "Risk"),
      detail: String(item?.detail || ""),
      severity: item?.severity === "high" || item?.severity === "low" ? item.severity : "medium",
    })) : fallback.risks,
    sources,
    methodology: String(raw.methodology || fallback.methodology),
    completedAt: Date.now(),
  };
}

async function synthesize(query: string, model: string, results: SpecialistResult[]): Promise<ResearchReport> {
  const fallback = fallbackReport(query, results);
  const compactResults = results.map((result) => ({ ...result, summary: result.summary.slice(0, 1800) }));
  const response = await chat({
    model,
    system: "You are the lead research editor. Merge specialist evidence without inventing facts, metrics, or sources. Resolve disagreements explicitly. Return strict JSON only, with concise but substantive prose.",
    user: `QUESTION:\n${query}\n\nSPECIALIST DOSSIERS:\n${JSON.stringify(compactResults)}\n\nReturn this shape:\n{"title":"","executiveSummary":"","confidence":0,"keyMetrics":[{"label":"","value":"","context":"","trend":"up|down|flat"}],"charts":[{"title":"","type":"bar|donut","data":[{"label":"","value":0}]}],"findings":[{"title":"","summary":"","evidence":[""],"agentIds":["exact-agent-id"],"confidence":0}],"comparisons":[{"title":"","columns":[""],"rows":[[""]]}],"recommendations":[{"title":"","detail":"","priority":"high|medium|low"}],"risks":[{"title":"","detail":"","severity":"high|medium|low"}],"sources":[{"title":"","url":"https://...","publisher":"","publishedAt":""}],"methodology":""}\nUse charts only for numeric evidence present in the dossiers. Cite only dossier URLs.`,
    maxTokens: 5000,
  });
  return normalizeReport(query, parseJson<ResearchReport>(response.text), fallback);
}

export async function runResearch(
  query: string,
  model: string,
  emit: (event: ResearchStreamEvent) => void,
): Promise<void> {
  const agents = RESEARCH_AGENT_IDS.map((id) => getAgent(id)).filter((agent): agent is Agent => Boolean(agent));
  if (agents.length !== RESEARCH_AGENT_IDS.length) {
    const missing = RESEARCH_AGENT_IDS.filter((id) => !getAgent(id));
    throw new Error(`Research council is incomplete: ${missing.join(", ")}`);
  }
  const { tools, liveWeb } = researchTools();
  emit({ type: "started", agents: agents.map(publicAgent), liveWeb });
  const results = await mapConcurrent(agents, 3, async (agent) => {
    emit({ type: "agent.status", agentId: agent.id, status: "working", message: `${agent.name} is investigating ${RESEARCH_AGENT_LENSES[agent.id].toLowerCase()}.` });
    try {
      const result = await runSpecialist(agent, query, model, tools);
      emit({ type: "agent.result", agentId: agent.id, summary: result.summary, confidence: result.confidence });
      emit({ type: "agent.status", agentId: agent.id, status: "done", message: `${agent.name} submitted evidence.` });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      emit({ type: "agent.status", agentId: agent.id, status: "failed", message: `${agent.name} could not complete: ${message}` });
      return normalizeSpecialist(agent, { summary: `Specialist unavailable: ${message}`, confidence: 0 }, "");
    }
  });
  emit({ type: "synthesis.status", message: "The lead editor is cross-checking evidence and building the visual report." });
  const report = await synthesize(query, model, results);
  emit({ type: "complete", report });
}
