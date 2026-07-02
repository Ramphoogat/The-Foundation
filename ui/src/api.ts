import type {
  Agent,
  AboutInfo,
  AppVersion,
  ApprovalRequest,
  Artifact,
  AuthUser,
  DebateStreamEvent,
  Division,
  FounderEvent,
  Gateway,
  KnowledgeEdge,
  KnowledgeNode,
  LocalModel,
  MemoryNote,
  Mission,
  MissionTemplate,
  ModelInfo,
  OllamaStatus,
  PendingPlanTask,
  ProviderPublic,
  ResearchAgentPublic,
  ServerInfo,
  Session,
  Settings,
  Skill,
  SkillComment,
  SwarmRun,
  SwarmStreamEvent,
  SwarmWorkspace,
  Task,
} from "@founder/shared";

const VOTER_ID_KEY = "founder.voter-id";
export const getVoterId = (): string => {
  let id = localStorage.getItem(VOTER_ID_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    localStorage.setItem(VOTER_ID_KEY, id);
  }
  return id;
};

const LS_TOKEN = "founder.auth.token";
export const getAuthToken = () => localStorage.getItem(LS_TOKEN) ?? undefined;
export const setAuthToken = (t: string | null) =>
  t ? localStorage.setItem(LS_TOKEN, t) : localStorage.removeItem(LS_TOKEN);

const authHeaders = (): Record<string, string> => {
  const t = getAuthToken();
  return t ? { "X-Auth-Token": t } : {};
};

const j = async <T>(r: Response): Promise<T> => {
  if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error ?? r.statusText);
  return r.json();
};
const get = (url: string) => fetch(url, { headers: authHeaders() });
const send = (method: string, url: string, body?: unknown) =>
  fetch(url, {
    method,
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export interface MissionSnapshot {
  mission: Mission;
  tasks: Task[];
  artifacts: Artifact[];
  events: FounderEvent[];
  approvals: ApprovalRequest[];
}
export interface SettingsBundle {
  settings: Settings;
  providers: ProviderPublic[];
  models: ModelInfo[];
}

export const api = {
  info: () => get("/api/info").then(j<ServerInfo>),
  about: () => get("/api/about").then(j<AboutInfo>),
  agents: () => get("/api/agents").then(j<Agent[]>),
  createAgent: (data: { name: string; division: string; divisionLabel?: string; divisionColor?: string; emoji?: string; vibe?: string; description?: string; persona?: string; tools?: string[]; avatarUrl?: string }) =>
    send("POST", "/api/agents", data).then(j<Agent>),
  divisions: () => get("/api/divisions").then(j<Division[]>),

  agent: (id: string) => get(`/api/agents/${id}`).then(j<Agent>),
  editAgent: (id: string, patch: Partial<Agent>) => send("PUT", `/api/agents/${id}`, patch).then(j<Agent>),
  restoreAgent: (id: string) => send("POST", `/api/agents/${id}/restore`).then(j<Agent>),

  sessions: () => get("/api/sessions").then(j<Session[]>),
  createSession: (name: string) => send("POST", "/api/sessions", { name }).then(j<Session>),
  renameSession: (id: string, name: string) => send("PUT", `/api/sessions/${id}`, { name }).then(j<Session>),
  deleteSession: (id: string) => send("DELETE", `/api/sessions/${id}`).then(j<{ ok: boolean }>),
  deleteAllSessions: () => send("DELETE", "/api/sessions").then(j<{ ok: boolean }>),

  missions: (sessionId?: string) =>
    get(`/api/missions${sessionId ? `?sessionId=${sessionId}` : ""}`).then(j<Mission[]>),
  mission: (id: string) => get(`/api/missions/${id}`).then(j<MissionSnapshot>),
  createMission: (desire: string, sessionId: string, model?: string, templateId?: string) =>
    send("POST", "/api/missions", { desire, sessionId, ...(model ? { model } : {}), ...(templateId ? { templateId } : {}) }).then(j<Mission>),
  deleteMission: (id: string) => send("DELETE", `/api/missions/${id}`).then(j<{ ok: boolean }>),
  approveMission: (id: string, tasks?: PendingPlanTask[]) =>
    send("POST", `/api/missions/${id}/approve`, tasks ? { tasks } : undefined).then(j<{ ok: boolean }>),
  rejectMission: (id: string) => send("POST", `/api/missions/${id}/reject`).then(j<{ ok: boolean }>),
  retryTask: (id: string) => send("POST", `/api/tasks/${id}/retry`).then(j<{ ok: boolean }>),
  abortMission: (id: string) => send("POST", `/api/missions/${id}/abort`).then(j<{ ok: boolean }>),
  resolveApproval: (id: string, decision: "approve" | "reject", input?: Record<string, unknown>, note?: string) =>
    send("POST", `/api/approvals/${id}/resolve`, { decision, ...(input ? { input } : {}), ...(note ? { note } : {}) })
      .then(j<{ approval: ApprovalRequest; resumed: boolean }>),

  settings: () => get("/api/settings").then(j<SettingsBundle>),
  researchAgents: () => get("/api/research/agents").then(j<ResearchAgentPublic[]>),
  updateSettings: (patch: Partial<Settings>) => send("PUT", "/api/settings", patch).then(j<Settings>),
  setProvider: (kind: string, body: { apiKey?: string; baseUrl?: string }) =>
    send("PUT", `/api/providers/${kind}`, body).then(j<ProviderPublic[]>),
  deleteProviderKey: (kind: string) =>
    send("DELETE", `/api/providers/${kind}/key`).then(j<ProviderPublic[]>),
  createProvider: (data: { kind: string; label: string; baseUrl: string; apiKey?: string; models?: Array<{ id: string; label: string; contextWindow: number; priceInPerM: number; priceOutPerM: number }> }) =>
    send("POST", "/api/providers", data).then(j<ProviderPublic[]>),
  deleteCustomProvider: (kind: string) =>
    send("DELETE", `/api/providers/${kind}`).then(j<ProviderPublic[]>),
  revealProviderKey: (kind: string) =>
    get(`/api/providers/${kind}/key`).then(j<{ key: string | null }>),
  testProvider: (kind: string, model?: string) =>
    send("POST", `/api/providers/${kind}/test`, { model }).then(
      j<{ ok: boolean; sample?: string; error?: string }>,
    ),

  skills: () => get("/api/skills").then(j<Skill[]>),
  shareSkill: (id: string, authorName?: string) =>
    send("POST", `/api/skills/${id}/share`, { authorName }).then(j<Skill>),
  unshareSkill: (id: string) =>
    send("DELETE", `/api/skills/marketplace/community/${id}`).then(j<{ ok: boolean }>),
  installSkill: (id: string, installed: boolean) =>
    send("POST", `/api/skills/${id}/install`, { installed }).then(j<Skill[]>),
  createSkill: (s: { name: string; description?: string; category?: string; tags?: string[]; instructions: string; installed?: boolean }) =>
    send("POST", "/api/skills", s).then(j<Skill>),
  uploadSkill: (filename: string, content: string) =>
    send("POST", "/api/skills/upload", { filename, content }).then(j<Skill>),
  importSkillFromUrl: (url: string) =>
    send("POST", "/api/skills/import-url", { url }).then(j<Skill>),
  deleteSkill: (id: string) => send("DELETE", `/api/skills/${id}`).then(j<{ ok: boolean }>),

  ollamaStatus: () => get("/api/local/status").then(j<OllamaStatus>),
  localModels: () => get("/api/local/models").then(j<LocalModel[]>),
  removeLocalModel: (name: string) =>
    send("DELETE", `/api/local/models/${encodeURIComponent(name)}`).then(j<{ ok: boolean }>),

  memories: () => get("/api/memories").then(j<MemoryNote[]>),
  searchMemories: (query: string, limit = 50) =>
    send("POST", "/api/memories/search", { query, limit }).then(j<MemoryNote[]>),
  addMemory: (m: { scope: string; title: string; content: string; tier?: string; importance?: number; tags?: string[] }) =>
    send("POST", "/api/memories", m).then(j<MemoryNote>),
  deleteMemory: (id: string) => send("DELETE", `/api/memories/${id}`).then(j<{ ok: boolean }>),

  templates: () => get("/api/templates").then(j<MissionTemplate[]>),
  saveAsTemplate: (missionId: string, name: string) =>
    send("POST", "/api/templates", { missionId, name }).then(j<MissionTemplate>),
  deleteTemplate: (id: string) => send("DELETE", `/api/templates/${id}`).then(j<{ ok: boolean }>),

  toolKeysSet: () => get("/api/tools/keys").then(j<Record<string, boolean>>),
  setToolKey: (name: string, key: string) =>
    send("PUT", `/api/tools/keys/${name}`, { key }).then(j<{ ok: boolean; hasKey: boolean }>),
  deleteToolKey: (name: string) =>
    send("DELETE", `/api/tools/keys/${name}`).then(j<{ ok: boolean }>),
  revealToolKey: (name: string) =>
    get(`/api/tools/keys/${name}`).then(j<{ key: string | null }>),

  // ---- auth (status + users are always public — needed before login) --------
  authStatus: () => fetch("/api/auth/status").then(j<{ enabled: boolean }>),
  authUsers: () => fetch("/api/auth/users").then(j<AuthUser[]>),
  authLogin: (userId: string, pin: string) =>
    send("POST", "/api/auth/login", { userId, pin }).then(j<{ ok: boolean; token: string | null; userId: string | null; role: string }>),
  authSetup: (newPin: string, currentPin?: string, name?: string) =>
    send("POST", "/api/auth/setup", { newPin, currentPin, name }).then(j<{ ok: boolean }>),
  authDisable: (pin: string) =>
    send("POST", "/api/auth/disable", { pin }).then(j<{ ok: boolean }>),
  authLogout: () => send("DELETE", "/api/auth/logout").then(j<{ ok: boolean }>),
  authCreateUser: (name: string, pin: string, role: "admin" | "member", emoji?: string, color?: string) =>
    send("POST", "/api/auth/users", { name, pin, role, emoji, color }).then(j<AuthUser>),
  authUpdateUser: (id: string, updates: { name?: string; newPin?: string; currentPin?: string; emoji?: string; color?: string }) =>
    send("PUT", `/api/auth/users/${id}`, updates).then(j<AuthUser>),
  authDeleteUser: (id: string) =>
    send("DELETE", `/api/auth/users/${id}`).then(j<{ ok: boolean }>),

  // ---- skill marketplace -----------------------------------------------------
  marketplaceSkills: () =>
    get(`/api/skills/marketplace?v=${getVoterId()}`).then(
      j<(Skill & { author?: string; stars?: number; starredByMe?: boolean; commentCount?: number })[]>
    ),
  starSkill: (skillId: string) =>
    send("POST", `/api/skills/marketplace/${skillId}/star`, { voterId: getVoterId() }).then(
      j<{ starred: boolean; count: number }>
    ),
  listSkillComments: (skillId: string) =>
    get(`/api/skills/marketplace/${skillId}/comments`).then(j<SkillComment[]>),
  addSkillComment: (skillId: string, author: string, text: string) =>
    send("POST", `/api/skills/marketplace/${skillId}/comments`, { author, text }).then(j<SkillComment>),
  deleteSkillComment: (skillId: string, commentId: string) =>
    send("DELETE", `/api/skills/marketplace/comments/${commentId}`, { skillId }).then(j<{ ok: boolean }>),
  importMarketplaceSkill: (id: string) =>
    send("POST", "/api/skills/marketplace/import", { id }).then(j<Skill>),

  graph: () => get("/api/graph").then(j<{ nodes: KnowledgeNode[]; edges: KnowledgeEdge[] }>),
  deleteGraphNode: (id: string) => send("DELETE", `/api/graph/nodes/${id}`).then(j<{ ok: boolean }>),
  clearGraph: () => send("DELETE", "/api/graph").then(j<{ ok: boolean }>),

  exportMissionUrl: (id: string) => `/api/missions/${id}/export`,
  analytics: () =>
    get("/api/analytics").then(
      j<{
        totalSpend: number; missionCount: number; completedCount: number; taskCount: number;
        byAgent: Array<{ agentName: string; emoji: string; spendUsd: number; taskCount: number }>;
        byDay: Array<{ date: string; spendUsd: number; missionCount: number }>;
        byModel: Array<{ model: string; spendUsd: number; taskCount: number }>;
      }>
    ),

  gateways: () => get("/api/gateways").then(j<Gateway[]>),
  updateGateway: (platform: string, body: { config?: Record<string, string>; secrets?: Record<string, string> }) =>
    send("PUT", `/api/gateways/${platform}`, body).then(j<Gateway[]>),
  testGateway: (platform: string) =>
    send("POST", `/api/gateways/${platform}/test`).then(j<{ ok: boolean; error?: string; detail?: string }>),

  approvals: (missionId?: string) =>
    get(`/api/approvals${missionId ? `?missionId=${missionId}` : ""}`).then(j<ApprovalRequest[]>),

  // ---- swarm workspaces ------------------------------------------------------
  listVersions: () => get("/api/versions").then(j<AppVersion[]>),
  createVersion: (label: string, description?: string) =>
    send("POST", "/api/versions", { label, description }).then(j<AppVersion>),
  renameVersion: (id: string, label: string) => send("PUT", `/api/versions/${id}`, { label }).then(j<AppVersion>),
  restoreVersion: (id: string) => send("POST", `/api/versions/${id}/restore`).then(j<{ ok: boolean }>),
  deleteVersion: (id: string) => send("DELETE", `/api/versions/${id}`).then(j<{ ok: boolean }>),
  listDeletedVersions: () => get("/api/versions/trash").then(j<AppVersion[]>),
  untrashVersion: (id: string) => send("POST", `/api/versions/trash/${id}/restore`).then(j<AppVersion>),
  permanentlyDeleteVersion: (id: string) => send("DELETE", `/api/versions/trash/${id}`).then(j<{ ok: boolean }>),

  listWorkspaces: () => get("/api/workspaces").then(j<SwarmWorkspace[]>),
  createWorkspace: (name: string) => send("POST", "/api/workspaces", { name }).then(j<SwarmWorkspace>),
  getWorkspace: (id: string) => get(`/api/workspaces/${id}`).then(j<SwarmWorkspace>),
  saveWorkspace: (id: string, patch: Partial<Pick<SwarmWorkspace, "name" | "nodes" | "edges">>) =>
    send("PUT", `/api/workspaces/${id}`, patch).then(j<SwarmWorkspace>),
  deleteWorkspace: (id: string) => send("DELETE", `/api/workspaces/${id}`).then(j<{ ok: boolean }>),
  runWorkspace: (id: string, desire?: string) =>
    send("POST", `/api/workspaces/${id}/run`, { desire: desire ?? "" }).then(j<{ runId: string }>),
  getSwarmRun: (runId: string) => get(`/api/swarm/runs/${runId}`).then(j<SwarmRun>),
  abortSwarmRun: (runId: string) => send("POST", `/api/swarm/runs/${runId}/abort`).then(j<{ ok: boolean }>),
  listSwarmRuns: (workspaceId: string) => get(`/api/workspaces/${workspaceId}/runs`).then(j<SwarmRun[]>),

  swarmStream: (runId: string, onEvent: (e: SwarmStreamEvent) => void): (() => void) => {
    const token = getAuthToken();
    const url = `/api/swarm/stream?runId=${encodeURIComponent(runId)}${token ? `&token=${encodeURIComponent(token)}` : ""}`;
    const es = new EventSource(url);
    es.onmessage = (ev) => {
      try { onEvent(JSON.parse(ev.data)); } catch { /* skip */ }
    };
    return () => es.close();
  },

  debate: (
    config: { question: string; agentIds?: string[]; rounds?: number; model?: string },
    onEvent: (e: DebateStreamEvent) => void,
  ): Promise<void> => {
    return fetch("/api/debate", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(config),
    }).then(async res => {
      if (!res.ok || !res.body) throw new Error("Debate stream failed");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (line.startsWith("data: ")) {
            try { onEvent(JSON.parse(line.slice(6))); } catch { /* skip malformed */ }
          }
        }
      }
    });
  },
};
