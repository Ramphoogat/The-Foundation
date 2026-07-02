// Shared domain types — the contract between the orchestration server and the dashboard UI.
// Mirrors the "company" metaphor: a Mission is what the founder desires; the Crew is the
// team of agents assembled to deliver it; Tasks are atomic units of work with dependencies;
// Artifacts are the deliverables produced.

export type DivisionId =
  | "academic"
  | "design"
  | "engineering"
  | "finance"
  | "game-development"
  | "gis"
  | "marketing"
  | "paid-media"
  | "product"
  | "project-management"
  | "sales"
  | "security"
  | "spatial-computing"
  | "specialized"
  | "support"
  | "testing";

export interface Division {
  id: DivisionId | string;
  label: string;
  icon: string; // Lucide icon name (PascalCase)
  color: string; // hex
  agentCount: number;
}

/** A single agency-agent loaded from a markdown persona file. */
export interface Agent {
  id: string; // slug, e.g. "engineering-frontend-developer"
  name: string; // "Frontend Developer"
  division: string; // "engineering"
  description: string;
  color: string;
  emoji: string;
  vibe: string;
  /** The full markdown persona body — used verbatim as the agent's system prompt. */
  persona: string;
  /** True when the founder has edited this agent away from its original file. */
  edited?: boolean;
  /** Tool names this agent may use, e.g. ["web_search", "code_exec"]. Absent/empty = no tools. */
  tools?: string[];
  /** Custom avatar image URL. Falls back to emoji if absent. */
  avatarUrl?: string;
}

/** A workspace — like a separate "company" with its own missions and crew history. */
export interface Session {
  id: string;
  name: string;
  createdAt: number;
}

// ---- providers & models ----------------------------------------------------

export type ProviderKind =
  | "anthropic"
  | "openai"
  | "google"
  | "xai"
  | "mistral"
  | "deepseek"
  | "groq"
  | "openrouter"
  | "openai-compat"
  | "agent-router"
  | "zai"
  | "nvidia"
  | "ollama"
  | (string & {});

export interface ModelInfo {
  id: string; // provider-native model id
  label: string;
  provider: ProviderKind;
  contextWindow: number;
  /** USD per million tokens. */
  priceInPerM: number;
  priceOutPerM: number;
}

/** A locally-installed Ollama model. */
export interface LocalModel {
  id: string;           // e.g. "llama3.2:3b"
  name: string;         // "Llama 3.2 3B"
  family: string;       // "LLaMA"
  params: string;       // "3B"
  sizeGb: number;       // estimated download size
  contextWindow: number;
  description: string;
  tags: string[];
  installed: boolean;
  installedSizeGb?: number;
}

export interface OllamaStatus {
  running: boolean;
  version?: string;
  installedIds: string[];
}

/** Provider config as exposed to the UI — the API key is never sent, only whether one is set. */
export interface ProviderPublic {
  kind: string;
  label: string;
  baseUrl?: string;
  hasKey: boolean;
  /** Redacted key preview, e.g. "sk-ant-••••••••••••ab12" — safe to display. */
  maskedKey?: string;
  models: ModelInfo[];
  /** True for user-defined providers — they can be deleted. */
  isCustom?: boolean;
}

export interface Settings {
  /** Model used by the orchestrator/planner. */
  plannerModel: string;
  /** Default model agents use unless overridden. */
  defaultModel: string;
  /** Per-agent model override: agentId -> modelId. */
  agentModels: Record<string, string>;
  /** Hard spend cap per mission, USD. */
  missionBudgetUsd: number;
  /** Pace between sequential agent hand-offs, ms (the "harmony" reveal). */
  handoffDelayMs: number;
  /** Master toggle — give agents access to tools (web search, web fetch). */
  toolsEnabled: boolean;
  /** Enable the web_search tool (requires Brave Search API key). */
  webSearchEnabled: boolean;
  /** Enable the web_fetch tool (free — fetches any URL). */
  webFetchEnabled: boolean;
  /** Enable the firecrawl_scrape tool (requires a Firecrawl API key). */
  firecrawlEnabled?: boolean;
  /** Enable secure multi-language execution in an E2B micro-VM. */
  sandboxExecEnabled?: boolean;
  /** Enable structured Git lifecycle operations inside the mission sandbox. */
  gitLifecycleEnabled?: boolean;
  /** Enable mission-scoped Playwright browser automation. */
  browserControlEnabled?: boolean;
  /** Comma-separated browser navigation host allowlist. */
  browserAllowedHosts?: string;
  /** Enable screenshot/OCR desktop control inside the E2B sandbox. */
  desktopControlEnabled?: boolean;
  /** Pause configured high-impact tool calls until a founder decides. */
  hitlEnabled?: boolean;
  /** Comma-separated tool names requiring approval. */
  hitlTools?: string;
  /** Minutes before an unanswered approval is automatically rejected. */
  hitlTimeoutMinutes?: number;
  /** Run one cross-division review/revision pass before finalizing artifacts. */
  peerReviewEnabled?: boolean;
  /** Preferred reviewer divisions in priority order. */
  peerReviewDivisions?: string;
  /** Division-level model override: divisionId -> modelId. Falls back to defaultModel. */
  divisionModels?: Record<string, string>;
  /**
   * Spoof an allowlisted client (Codex CLI) header signature on AgentRouter requests.
   * AgentRouter rejects unrecognized clients with "unauthorized client detected"; this
   * makes a paid account usable from this app. Circumvents their access policy — defaults
   * on, but the user can disable it via the (?) explainer on the AgentRouter provider card.
   */
  agentRouterSpoof?: boolean;
  /** Extract named entities from artifacts into a knowledge graph and inject graph context into agent prompts. */
  graphRagEnabled?: boolean;
  /** External memory backend. "local" uses the built-in lexical retriever; "mem0" and "zep" delegate to cloud services. */
  memoryBackend?: "local" | "mem0" | "zep";
  /** Mem0 cloud API key (https://app.mem0.ai → API Keys). */
  mem0ApiKey?: string;
  /** Zep server base URL (e.g. http://localhost:8000 for self-hosted). */
  zepApiUrl?: string;
  /** Zep API key (required for Zep Cloud; leave blank for self-hosted with no auth). */
  zepApiKey?: string;
  /** Zep document collection name (default: "founder"). */
  zepCollection?: string;
}

// ---- knowledge graph --------------------------------------------------------

export type EntityType = "person" | "company" | "technology" | "concept" | "product" | "methodology" | "other";

export interface KnowledgeNode {
  id: string;
  /** Canonical entity name, e.g. "React", "OpenAI", "JWT". */
  label: string;
  type: EntityType;
  /** One-sentence description derived from mission artifacts. */
  description: string;
  /** IDs of missions that contributed to this node. */
  missionIds: string[];
  updatedAt: number;
}

export interface KnowledgeEdge {
  id: string;
  fromId: string;
  toId: string;
  /** Verb-phrase relation, e.g. "uses", "built_by", "competes_with", "integrates_with". */
  relation: string;
  missionIds: string[];
  updatedAt: number;
}

// ---- missions, tasks, artifacts --------------------------------------------

export type MissionStatus =
  | "planning"
  | "awaiting_approval"
  | "running"
  | "waiting_for_approval"
  | "blocked"
  | "completed"
  | "failed"
  | "aborted";

/** A task captured during the planning phase, before user approval materialises it. */
export interface PendingPlanTask {
  id: string;        // relative, e.g. "t1"
  title: string;
  brief: string;
  agentId: string;
  agentName: string;
  emoji: string;
  dependsOn: string[];
}

export interface Mission {
  id: string;
  sessionId: string;
  title: string;
  desire: string;
  status: MissionStatus;
  createdAt: number;
  updatedAt: number;
  budgetUsd: number;
  spentUsd: number;
  strategy?: string;
  crew: CrewMember[];
  /** Tasks waiting for user approval — populated during "awaiting_approval" phase. */
  pendingTasks?: PendingPlanTask[];
  /** Per-dispatch model override, stored so approval can reuse the same model. */
  modelOverride?: string;
  /** ISO timestamp (ms) when execution completed or failed. */
  finishedAt?: number;
  /** Raw error message when status is "failed". */
  error?: string;
}

export interface CrewMember {
  agentId: string;
  agentName: string;
  division: string;
  emoji: string;
  color: string;
  rationale: string;
}

/** Kanban-aligned lifecycle. Columns: triage → todo → ready → running → blocked → done. */
export type TaskStatus = "triage" | "todo" | "ready" | "running" | "waiting_approval" | "blocked" | "done" | "failed";

export const KANBAN_COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: "triage", label: "Triage" },
  { id: "todo", label: "To-Do" },
  { id: "ready", label: "Ready" },
  { id: "running", label: "Running" },
  { id: "waiting_approval", label: "Approval" },
  { id: "blocked", label: "Blocked" },
  { id: "done", label: "Done" },
];

export interface Task {
  id: string;
  missionId: string;
  title: string;
  brief: string;
  agentId: string;
  agentName: string;
  emoji: string;
  status: TaskStatus;
  dependsOn: string[];
  order: number;
  model?: string; // model that executed this task
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  costUsd: number;
  tokensIn: number;
  tokensOut: number;
  artifactId?: string;
  error?: string;
  reviewerAgentName?: string;
  reviewFeedback?: string;
  reviewStatus?: "passed" | "revised" | "advisory";
}

export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired";

export interface ApprovalRequest {
  id: string;
  missionId: string;
  taskId: string;
  agentName: string;
  toolName: string;
  input: Record<string, unknown>;
  status: ApprovalStatus;
  createdAt: number;
  resolvedAt?: number;
  resolvedInput?: Record<string, unknown>;
  note?: string;
  consumedAt?: number;
}

export type ArtifactKind = "markdown" | "code" | "json" | "text";

export interface Artifact {
  id: string;
  missionId: string;
  taskId: string;
  agentName: string;
  title: string;
  kind: ArtifactKind;
  language?: string;
  content: string;
  createdAt: number;
  /** Increments on task retry — 1 is the first run. */
  version?: number;
}

// ---- skills, memory, gateways ----------------------------------------------

export interface Skill {
  id: string;
  name: string;
  description: string;
  category: string;
  /** Free-form tags for filtering and routing. */
  tags: string[];
  /** Injected into agent prompts when installed. */
  instructions: string;
  installed: boolean;
  /** True when the founder created or uploaded this skill (vs. the built-in seeds). */
  custom?: boolean;
  /** Original remote source for URL imports. */
  sourceUrl?: string;
  /** Set when this skill has been shared to the community marketplace. */
  sharedBy?: string;
  /** Unix ms timestamp when the skill was shared. */
  sharedAt?: number;
  /** True when this entry came from the community marketplace (not hardcoded catalog). */
  isCommunity?: boolean;
}

// ---- skill community ---------------------------------------------------------

export interface SkillComment {
  id: string;
  skillId: string;
  author: string;
  text: string;
  createdAt: number;
}

export type MemoryScope = "global" | string; // "global" or an agentId

/**
 * episodic   — what happened: mistakes, outcomes, specific execution history
 * semantic   — domain facts: technical details, business rules, entity relationships
 * procedural — how to do things: patterns, workflows, reusable techniques
 * preference — user/team preferences: technology choices, style, tone, constraints
 */
export type MemoryTier = "episodic" | "semantic" | "procedural" | "preference";

export interface MemoryNote {
  id: string;
  scope: MemoryScope;
  title: string;
  content: string;
  createdAt: number;
  /** Memory category — defaults to "semantic" for manually created notes. */
  tier?: MemoryTier;
  /** 0–1 importance score. Higher = more likely to be selected under context pressure. */
  importance?: number;
  /** True when auto-generated by the LLM extractor after a mission completes. */
  autoGenerated?: boolean;
  /** Mission that generated this memory (when autoGenerated is true). */
  missionId?: string;
  /** Free-form tags for filtering. */
  tags?: string[];
}

export type GatewayPlatform =
  | "telegram"
  | "whatsapp"
  | "discord"
  | "slack"
  | "email"
  | "sms"
  | "wechat"
  | "home-assistant"
  | "webhook";

export type GatewayStatus = "disconnected" | "connected" | "error";

export interface Gateway {
  platform: GatewayPlatform;
  label: string;
  status: GatewayStatus;
  /** True when an outbound adapter is implemented (vs. config-only scaffold). */
  functional: boolean;
  /** Non-secret config (e.g. webhook URL, channel). Secrets are stored server-side only. */
  config: Record<string, string>;
  hint: string;
}

// ---- events ----------------------------------------------------------------

export type EventType =
  | "mission.created"
  | "mission.planning"
  | "mission.crew"
  | "mission.status"
  | "mission.strategy"
  | "task.created"
  | "task.status"
  | "task.thinking" // agent is about to start / handing off
  | "task.delta"
  | "task.tool_call" // agent invoked a tool (web search, web fetch, etc.)
  | "task.cost"
  | "approval.requested"
  | "approval.resolved"
  | "task.review"
  | "artifact.created"
  | "log";

export interface FounderEvent {
  id: string;
  type: EventType;
  missionId: string;
  ts: number;
  message?: string;
  agentName?: string;
  emoji?: string;
  data?: unknown;
}

export interface PlanResult {
  strategy: string;
  crew: CrewMember[];
  tasks: Array<{
    id: string;
    title: string;
    brief: string;
    agentId: string;
    dependsOn: string[];
  }>;
}

export interface ServerInfo {
  agentCount: number;
  divisionCount: number;
  configured: boolean; // at least one provider has a key
  plannerModel: string;
  defaultModel: string;
}

// ---- creator, project credits & developer releases -------------------------

export interface DeveloperRelease {
  version: string;
  title: string;
  releasedAt: string;
  current?: boolean;
  changes: string[];
}

export interface GitHubContributor {
  login: string;
  avatarUrl: string;
  profileUrl: string;
  contributions: number;
}

export interface GitHubProjectStats {
  repository: string;
  repositoryUrl: string;
  relationship: string;
  stars: number;
  forks: number;
  openIssues: number;
  contributors: GitHubContributor[];
  fetchedAt: number;
}

export interface AboutInfo {
  productName: string;
  creator: {
    name: string;
    role: string;
    copyright: string;
  };
  currentVersion: string;
  summary: string;
  github: GitHubProjectStats | null;
  githubError?: string;
  releases: DeveloperRelease[];
}

// ---- dedicated research workspace ----------------------------------------

export type ResearchAgentState = "queued" | "working" | "done" | "failed";

export interface ResearchSource {
  title: string;
  url: string;
  publisher?: string;
  publishedAt?: string;
}

export interface ResearchMetric {
  label: string;
  value: string;
  context?: string;
  trend?: "up" | "down" | "flat";
}

export interface ResearchChart {
  title: string;
  type: "bar" | "donut";
  data: Array<{ label: string; value: number }>;
}

export interface ResearchFinding {
  title: string;
  summary: string;
  evidence: string[];
  agentIds: string[];
  confidence: number;
}

export interface ResearchComparison {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface ResearchRecommendation {
  title: string;
  detail: string;
  priority: "high" | "medium" | "low";
}

export interface ResearchReport {
  title: string;
  executiveSummary: string;
  confidence: number;
  keyMetrics: ResearchMetric[];
  charts: ResearchChart[];
  findings: ResearchFinding[];
  comparisons: ResearchComparison[];
  recommendations: ResearchRecommendation[];
  risks: Array<{ title: string; detail: string; severity: "high" | "medium" | "low" }>;
  sources: ResearchSource[];
  methodology: string;
  completedAt: number;
}

export interface ResearchAgentPublic {
  id: string;
  name: string;
  division: string;
  description: string;
  color: string;
  emoji: string;
  lens: string;
}

export type ResearchStreamEvent =
  | { type: "started"; agents: ResearchAgentPublic[]; liveWeb: boolean }
  | { type: "agent.status"; agentId: string; status: ResearchAgentState; message: string }
  | { type: "agent.result"; agentId: string; summary: string; confidence: number }
  | { type: "synthesis.status"; message: string }
  | { type: "complete"; report: ResearchReport }
  | { type: "error"; error: string };

/** A saved mission plan — relaunch it to skip the planning phase entirely. */
export interface MissionTemplate {
  id: string;
  name: string;
  description: string;
  strategy: string;
  crew: CrewMember[];
  tasks: PendingPlanTask[];
  createdAt: number;
  sourceMissionId: string;
}

export interface AuthUser {
  id: string;
  name: string;
  role: "admin" | "member";
  emoji: string;
  color: string;
}

// ---- multi-agent debate -------------------------------------------------------

export interface DebateParticipant {
  id: string;
  name: string;
  emoji: string;
  color: string;
  division: string;
}

export type DebateStreamEvent =
  | { type: "debate.started"; participants: DebateParticipant[]; rounds: number; question: string }
  | { type: "round.start"; round: number; total: number }
  | { type: "argument.start"; agentId: string }
  | { type: "argument.delta"; agentId: string; chunk: string }
  | { type: "argument.done"; agentId: string; text: string }
  | { type: "synthesis.start" }
  | { type: "synthesis.delta"; chunk: string }
  | { type: "synthesis.done"; text: string }
  | { type: "debate.complete" }
  | { type: "error"; error: string };

// ---- visual swarm canvas ---------------------------------------------------

export type SwarmNodeKind = "start" | "agent" | "gateway" | "note";
export type SwarmNodeStatus = "idle" | "running" | "done" | "failed" | "skipped";

export interface SwarmNodeData {
  kind: SwarmNodeKind;
  label: string;
  // agent
  agentId?: string;
  agentEmoji?: string;
  agentDivision?: string;
  agentColor?: string;
  // start
  prompt?: string;
  // gateway
  gatewayPlatform?: string;
  // note
  noteText?: string;
}

export interface SwarmCanvasNode {
  id: string;
  type: string;  // "startNode" | "agentNode" | "gatewayNode" | "noteNode"
  position: { x: number; y: number };
  data: SwarmNodeData;
}

export interface SwarmCanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  /** Which predecessor outcome this edge fires on. Defaults to "always". */
  condition?: "always" | "success" | "failure";
  label?: string;
}

export interface SwarmWorkspace {
  id: string;
  name: string;
  nodes: SwarmCanvasNode[];
  edges: SwarmCanvasEdge[];
  createdAt: number;
  updatedAt: number;
}

export type SwarmRunStatus = "running" | "completed" | "failed" | "aborted";

export interface SwarmRun {
  id: string;
  workspaceId: string;
  status: SwarmRunStatus;
  nodeStatuses: Record<string, SwarmNodeStatus>;
  nodeOutputs: Record<string, string>;
  startedAt: number;
  endedAt?: number;
  error?: string;
}

export type SwarmStreamEvent =
  | { type: "node.status"; nodeId: string; status: SwarmNodeStatus; output?: string }
  | { type: "node.delta"; nodeId: string; delta: string }
  | { type: "run.done"; status: "completed" | "failed"; error?: string };

// ---- version control ---------------------------------------------------------

export interface AppVersion {
  id: string;
  /** Auto-assigned sequential identifier, e.g. "v.0", "v.1". Immutable after creation. */
  tag: string;
  /** User-editable display name. Defaults to the tag if left blank. */
  label: string;
  /** Optional notes describing what this version represents. */
  description?: string;
  createdAt: number;
  /** Set when soft-deleted; version moves to trash. Absent on active versions. */
  deletedAt?: number;
  /** Snapshot of app configuration (no API keys or secrets). */
  snapshot: Record<string, unknown>;
}
