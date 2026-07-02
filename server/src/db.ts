import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import type {
  Mission,
  MissionTemplate,
  Task,
  Artifact,
  FounderEvent,
  Settings,
  Skill,
  SkillComment,
  MemoryNote,
  Gateway,
  ProviderKind,
  Session,
  Agent,
  LocalModel,
  AuthUser,
  ApprovalRequest,
  KnowledgeNode,
  KnowledgeEdge,
  SwarmWorkspace,
  SwarmRun,
  AppVersion,
} from "@founder/shared";

// Repository layer. Backed by an in-memory store persisted to a single JSON file after each
// write — zero native dependencies, runs on any Node version. The `dbo` API is the surface a
// production deployment would reimplement against Postgres (paperclip's target). Provider API
// keys live here too (server-side only) and are never serialized to the client.

type StoredUser = AuthUser & { hash: string };
interface AuthConfig { enabled: boolean; hash?: string; users?: StoredUser[]; }

interface StoredCustomProvider {
  kind: string;
  label: string;
  baseUrl: string;
  apiKey?: string;
  models: Array<{ id: string; label: string; contextWindow: number; priceInPerM: number; priceOutPerM: number }>;
  createdAt: number;
}

interface Store {
  sessions: Record<string, Session>;
  missions: Record<string, Mission>;
  tasks: Record<string, Task>;
  artifacts: Record<string, Artifact>;
  events: FounderEvent[];
  settings: Settings | null;
  providerKeys: Partial<Record<ProviderKind, string>>;
  providerBaseUrls: Partial<Record<ProviderKind, string>>;
  agentOverrides: Record<string, Partial<Agent>>;
  skills: Record<string, Skill>;
  memories: Record<string, MemoryNote>;
  gateways: Record<string, Gateway>;
  gatewaySecrets: Record<string, Record<string, string>>;
  localModels: Record<string, LocalModel>;
  toolKeys: Record<string, string>;
  templates: Record<string, MissionTemplate>;
  auth: AuthConfig;
  approvals: Record<string, ApprovalRequest>;
  knowledgeNodes: Record<string, KnowledgeNode>;
  knowledgeEdges: Record<string, KnowledgeEdge>;
  swarmWorkspaces: Record<string, SwarmWorkspace>;
  swarmRuns: Record<string, SwarmRun>;
  customProviders: StoredCustomProvider[];
  versions: Record<string, AppVersion>;
  communitySkills: Record<string, Skill>;
  skillStars: Record<string, string[]>;        // skillId → voter IDs
  skillComments: Record<string, SkillComment[]>; // skillId → comments
}

fs.mkdirSync(config.dataDir, { recursive: true });
const FILE = path.join(config.dataDir, "founder.json");

const store: Store = withDefaults(load());

function load(): Partial<Store> {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

function withDefaults(s: Partial<Store>): Store {
  return {
    sessions: s.sessions ?? {},
    missions: s.missions ?? {},
    tasks: s.tasks ?? {},
    artifacts: s.artifacts ?? {},
    events: s.events ?? [],
    settings: s.settings ?? null,
    providerKeys: s.providerKeys ?? {},
    providerBaseUrls: s.providerBaseUrls ?? {},
    agentOverrides: s.agentOverrides ?? {},
    skills: s.skills ?? {},
    memories: s.memories ?? {},
    gateways: s.gateways ?? {},
    gatewaySecrets: s.gatewaySecrets ?? {},
    localModels: s.localModels ?? {},
    toolKeys: s.toolKeys ?? {},
    templates: s.templates ?? {},
    auth: s.auth ?? { enabled: false },
    approvals: s.approvals ?? {},
    knowledgeNodes: s.knowledgeNodes ?? {},
    knowledgeEdges: s.knowledgeEdges ?? {},
    swarmWorkspaces: s.swarmWorkspaces ?? {},
    swarmRuns: s.swarmRuns ?? {},
    customProviders: s.customProviders ?? [],
    versions: s.versions ?? {},
    communitySkills: s.communitySkills ?? {},
    skillStars: s.skillStars ?? {},
    skillComments: s.skillComments ?? {},
  };
}

let flushQueued = false;
function flush() {
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(() => {
    flushQueued = false;
    fs.writeFile(FILE, JSON.stringify(store), () => {});
  });
}

const byCreated = <T extends { createdAt: number }>(a: T, b: T) => a.createdAt - b.createdAt;

export const dbo = {
  // ---- sessions ------------------------------------------------------------
  listSessions(): Session[] {
    return Object.values(store.sessions).sort((a, b) => a.createdAt - b.createdAt);
  },
  getSession(id: string): Session | undefined {
    return store.sessions[id];
  },
  addSession(s: Session) {
    store.sessions[s.id] = s;
    flush();
  },
  renameSession(id: string, name: string) {
    const s = store.sessions[id];
    if (s) { s.name = name; flush(); }
  },
  clearAllSessions() {
    store.sessions = {};
    store.missions = {};
    store.tasks = {};
    store.artifacts = {};
    store.events = store.events.filter(() => false);
    store.approvals = {};
    flush();
  },
  deleteSession(id: string) {
    delete store.sessions[id];
    // Cascade: remove the session's missions and their children.
    for (const m of Object.values(store.missions)) {
      if (m.sessionId === id) this.deleteMission(m.id);
    }
    flush();
  },

  // ---- agent overrides -----------------------------------------------------
  getAgentOverride(id: string): Partial<Agent> | undefined {
    return store.agentOverrides[id];
  },
  setAgentOverride(id: string, patch: Partial<Agent>) {
    store.agentOverrides[id] = { ...store.agentOverrides[id], ...patch };
    flush();
  },
  clearAgentOverride(id: string) {
    delete store.agentOverrides[id];
    flush();
  },
  allAgentOverrides(): Record<string, Partial<Agent>> {
    return store.agentOverrides;
  },

  // ---- missions ------------------------------------------------------------
  insertMission(m: Mission) {
    store.missions[m.id] = m;
    flush();
  },
  deleteMission(id: string) {
    delete store.missions[id];
    for (const t of Object.values(store.tasks)) if (t.missionId === id) delete store.tasks[t.id];
    for (const a of Object.values(store.artifacts)) if (a.missionId === id) delete store.artifacts[a.id];
    store.events = store.events.filter((e) => e.missionId !== id);
    for (const approval of Object.values(store.approvals)) if (approval.missionId === id) delete store.approvals[approval.id];
    flush();
  },
  updateMission(id: string, patch: Partial<Mission>) {
    const m = store.missions[id];
    if (!m) return;
    store.missions[id] = { ...m, ...patch, updatedAt: Date.now() };
    flush();
  },
  addSpend(id: string, delta: number) {
    const m = store.missions[id];
    if (!m) return;
    m.spentUsd += delta;
    m.updatedAt = Date.now();
    flush();
  },
  getMission(id: string): Mission | undefined {
    return store.missions[id];
  },
  listMissions(sessionId?: string): Mission[] {
    return Object.values(store.missions)
      .filter((m) => !sessionId || m.sessionId === sessionId)
      .sort((a, b) => b.createdAt - a.createdAt);
  },

  // ---- tasks ---------------------------------------------------------------
  listAllTasks(): Task[] {
    return Object.values(store.tasks);
  },
  insertTask(t: Task) {
    store.tasks[t.id] = t;
    flush();
  },
  updateTask(id: string, patch: Partial<Task>) {
    const t = store.tasks[id];
    if (!t) return;
    store.tasks[id] = { ...t, ...patch };
    flush();
  },
  getTask(id: string): Task | undefined {
    return store.tasks[id];
  },
  listTasks(missionId: string): Task[] {
    return Object.values(store.tasks)
      .filter((t) => t.missionId === missionId)
      .sort((a, b) => a.order - b.order);
  },

  // ---- human approvals -----------------------------------------------------
  insertApproval(approval: ApprovalRequest) {
    store.approvals[approval.id] = approval;
    flush();
  },
  getApproval(id: string): ApprovalRequest | undefined {
    return store.approvals[id];
  },
  updateApproval(id: string, patch: Partial<ApprovalRequest>) {
    const approval = store.approvals[id];
    if (!approval) return;
    store.approvals[id] = { ...approval, ...patch };
    flush();
  },
  listApprovals(missionId?: string): ApprovalRequest[] {
    return Object.values(store.approvals)
      .filter((approval) => !missionId || approval.missionId === missionId)
      .sort((a, b) => b.createdAt - a.createdAt);
  },

  // ---- artifacts -----------------------------------------------------------
  insertArtifact(a: Artifact) {
    store.artifacts[a.id] = a;
    flush();
  },
  listArtifacts(missionId: string): Artifact[] {
    return Object.values(store.artifacts)
      .filter((a) => a.missionId === missionId)
      .sort(byCreated);
  },

  // ---- events --------------------------------------------------------------
  insertEvent(e: FounderEvent) {
    store.events.push(e);
    if (store.events.length > 5000) store.events.splice(0, store.events.length - 5000);
    flush();
  },
  listEvents(missionId: string): FounderEvent[] {
    return store.events.filter((e) => e.missionId === missionId).sort((a, b) => a.ts - b.ts);
  },

  // ---- settings ------------------------------------------------------------
  getSettings(): Settings | null {
    return store.settings;
  },
  setSettings(s: Settings) {
    store.settings = s;
    flush();
  },

  // ---- provider keys (server-side only) ------------------------------------
  getProviderKey(kind: ProviderKind): string | undefined {
    return store.providerKeys[kind];
  },
  setProviderKey(kind: ProviderKind, key: string | null) {
    if (key) store.providerKeys[kind] = key;
    else delete store.providerKeys[kind];
    flush();
  },
  getProviderBaseUrl(kind: ProviderKind): string | undefined {
    return store.providerBaseUrls[kind];
  },
  setProviderBaseUrl(kind: ProviderKind, url: string | null) {
    if (url) store.providerBaseUrls[kind] = url;
    else delete store.providerBaseUrls[kind];
    flush();
  },
  // ---- custom (user-defined) providers ----------------------------------------
  listCustomProviders(): StoredCustomProvider[] {
    return store.customProviders ?? [];
  },
  getCustomProvider(kind: string): StoredCustomProvider | undefined {
    return (store.customProviders ?? []).find((cp) => cp.kind === kind);
  },
  upsertCustomProvider(cp: StoredCustomProvider) {
    const idx = (store.customProviders ?? []).findIndex((p) => p.kind === cp.kind);
    if (idx >= 0) store.customProviders[idx] = cp;
    else store.customProviders.push(cp);
    flush();
  },
  deleteCustomProvider(kind: string) {
    store.customProviders = (store.customProviders ?? []).filter((p) => p.kind !== kind);
    flush();
  },

  // ---- tool keys (server-side only) -------------------------------------------
  getToolKey(name: string): string | undefined {
    return store.toolKeys[name];
  },
  setToolKey(name: string, key: string | null) {
    if (key) store.toolKeys[name] = key;
    else delete store.toolKeys[name];
    flush();
  },
  hasToolKey(name: string): boolean {
    return Boolean(store.toolKeys[name]);
  },

  hasAnyKey(): boolean {
    const hasCloud = Object.values(store.providerKeys).some(Boolean);
    const hasLocal = Object.values(store.localModels).some((m) => m.installed);
    return hasCloud || hasLocal;
  },

  // ---- mission templates ---------------------------------------------------
  listTemplates(): MissionTemplate[] {
    return Object.values(store.templates).sort((a, b) => b.createdAt - a.createdAt);
  },
  getTemplate(id: string): MissionTemplate | undefined {
    return store.templates[id];
  },
  upsertTemplate(t: MissionTemplate) {
    store.templates[t.id] = t;
    flush();
  },
  deleteTemplate(id: string) {
    delete store.templates[id];
    flush();
  },

  // ---- local models (Ollama) ------------------------------------------------
  listLocalModels(): LocalModel[] {
    return Object.values(store.localModels).sort((a, b) => a.name.localeCompare(b.name));
  },
  upsertLocalModel(m: LocalModel) {
    store.localModels[m.id] = m;
    flush();
  },
  removeLocalModel(id: string) {
    delete store.localModels[id];
    flush();
  },

  // ---- skills --------------------------------------------------------------
  listSkills(): Skill[] {
    return Object.values(store.skills).sort((a, b) => a.name.localeCompare(b.name));
  },
  getSkill(id: string): Skill | undefined {
    return store.skills[id];
  },
  upsertSkill(s: Skill) {
    store.skills[s.id] = s;
    flush();
  },
  setSkillInstalled(id: string, installed: boolean) {
    const s = store.skills[id];
    if (s) {
      s.installed = installed;
      flush();
    }
  },
  deleteSkill(id: string) {
    delete store.skills[id];
    // Also remove from community marketplace if it was shared
    delete store.communitySkills[id];
    flush();
  },
  installedSkills(): Skill[] {
    return this.listSkills().filter((s) => s.installed);
  },

  // ---- memory --------------------------------------------------------------
  listMemories(): MemoryNote[] {
    return Object.values(store.memories).sort((a, b) => b.createdAt - a.createdAt);
  },
  addMemory(m: MemoryNote) {
    store.memories[m.id] = m;
    flush();
  },
  deleteMemory(id: string) {
    delete store.memories[id];
    flush();
  },
  memoriesFor(agentId: string): MemoryNote[] {
    return this.listMemories().filter((m) => m.scope === "global" || m.scope === agentId);
  },

  // ---- knowledge graph -------------------------------------------------------
  upsertNode(n: KnowledgeNode): KnowledgeNode {
    // Dedup by normalised label + type so the same entity mentioned across missions merges.
    const existing = Object.values(store.knowledgeNodes).find(
      (x) => x.label.toLowerCase() === n.label.toLowerCase() && x.type === n.type,
    );
    if (existing) {
      existing.description = n.description || existing.description;
      existing.missionIds = [...new Set([...existing.missionIds, ...n.missionIds])];
      existing.updatedAt = n.updatedAt;
      store.knowledgeNodes[existing.id] = existing;
      flush();
      return existing;
    }
    store.knowledgeNodes[n.id] = n;
    flush();
    return n;
  },
  upsertEdge(e: KnowledgeEdge) {
    const existing = Object.values(store.knowledgeEdges).find(
      (x) => x.fromId === e.fromId && x.toId === e.toId && x.relation === e.relation,
    );
    if (existing) {
      existing.missionIds = [...new Set([...existing.missionIds, ...e.missionIds])];
      existing.updatedAt = e.updatedAt;
      store.knowledgeEdges[existing.id] = existing;
    } else {
      store.knowledgeEdges[e.id] = e;
    }
    flush();
  },
  listNodes(): KnowledgeNode[] {
    return Object.values(store.knowledgeNodes).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  listEdges(): KnowledgeEdge[] {
    return Object.values(store.knowledgeEdges);
  },
  getNeighborhood(nodeIds: string[]): { nodes: KnowledgeNode[]; edges: KnowledgeEdge[] } {
    const idSet = new Set(nodeIds);
    const edges = Object.values(store.knowledgeEdges).filter(
      (e) => idSet.has(e.fromId) || idSet.has(e.toId),
    );
    const neighborIds = new Set<string>(nodeIds);
    for (const e of edges) { neighborIds.add(e.fromId); neighborIds.add(e.toId); }
    const nodes = [...neighborIds]
      .map((id) => store.knowledgeNodes[id])
      .filter(Boolean) as KnowledgeNode[];
    return { nodes, edges };
  },
  deleteNode(id: string) {
    delete store.knowledgeNodes[id];
    for (const [eid, e] of Object.entries(store.knowledgeEdges)) {
      if (e.fromId === id || e.toId === id) delete store.knowledgeEdges[eid];
    }
    flush();
  },
  clearGraph() {
    store.knowledgeNodes = {};
    store.knowledgeEdges = {};
    flush();
  },

  // ---- gateways ------------------------------------------------------------
  listGateways(): Gateway[] {
    return Object.values(store.gateways);
  },
  getGateway(platform: string): Gateway | undefined {
    return store.gateways[platform];
  },
  upsertGateway(g: Gateway) {
    store.gateways[g.platform] = g;
    flush();
  },
  deleteGateway(platform: string) {
    delete store.gateways[platform];
    delete store.gatewaySecrets[platform];
    flush();
  },
  setGatewaySecret(platform: string, secrets: Record<string, string>) {
    store.gatewaySecrets[platform] = { ...store.gatewaySecrets[platform], ...secrets };
    flush();
  },
  getGatewaySecret(platform: string): Record<string, string> {
    return store.gatewaySecrets[platform] ?? {};
  },

  // ---- auth ------------------------------------------------------------------
  getAuth(): AuthConfig {
    return store.auth;
  },
  setAuth(a: AuthConfig) {
    store.auth = a;
    flush();
  },
  listUsers(): StoredUser[] {
    return store.auth.users ?? [];
  },
  getUser(id: string): StoredUser | undefined {
    return (store.auth.users ?? []).find(u => u.id === id);
  },
  saveUser(user: StoredUser) {
    const users = store.auth.users ?? [];
    const idx = users.findIndex(u => u.id === user.id);
    if (idx >= 0) users[idx] = user; else users.push(user);
    store.auth = { ...store.auth, users };
    flush();
  },
  deleteUser(id: string) {
    store.auth = { ...store.auth, users: (store.auth.users ?? []).filter(u => u.id !== id) };
    flush();
  },

  // ---- swarm workspaces ----------------------------------------------------
  listWorkspaces(): SwarmWorkspace[] {
    return Object.values(store.swarmWorkspaces).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  getWorkspace(id: string): SwarmWorkspace | undefined {
    return store.swarmWorkspaces[id];
  },
  saveWorkspace(w: SwarmWorkspace) {
    store.swarmWorkspaces[w.id] = w;
    flush();
  },
  deleteWorkspace(id: string) {
    delete store.swarmWorkspaces[id];
    for (const r of Object.values(store.swarmRuns)) {
      if (r.workspaceId === id) delete store.swarmRuns[r.id];
    }
    flush();
  },

  // ---- swarm runs ----------------------------------------------------------
  insertSwarmRun(r: SwarmRun) {
    store.swarmRuns[r.id] = r;
    flush();
  },
  getSwarmRun(id: string): SwarmRun | undefined {
    return store.swarmRuns[id];
  },
  updateSwarmRun(id: string, patch: Partial<SwarmRun>) {
    const r = store.swarmRuns[id];
    if (!r) return;
    Object.assign(r, patch);
    flush();
  },
  listSwarmRuns(workspaceId: string): SwarmRun[] {
    return Object.values(store.swarmRuns)
      .filter(r => r.workspaceId === workspaceId)
      .sort((a, b) => b.startedAt - a.startedAt);
  },

  // ---- community marketplace -------------------------------------------------
  listCommunitySkills(): Skill[] {
    return Object.values(store.communitySkills).sort((a, b) => (b.sharedAt ?? 0) - (a.sharedAt ?? 0));
  },
  getCommunitySkill(id: string): Skill | undefined {
    return store.communitySkills[id];
  },
  upsertCommunitySkill(s: Skill) {
    store.communitySkills[s.id] = s;
    flush();
  },
  removeCommunitySkill(id: string) {
    delete store.communitySkills[id];
    flush();
  },

  // ---- skill stars -----------------------------------------------------------
  getSkillStarCount(skillId: string): number {
    return (store.skillStars[skillId] ?? []).length;
  },
  hasStarred(skillId: string, voterId: string): boolean {
    return (store.skillStars[skillId] ?? []).includes(voterId);
  },
  /** Toggle a star; returns true if now starred, false if now unstarred. */
  toggleSkillStar(skillId: string, voterId: string): boolean {
    const list = store.skillStars[skillId] ?? [];
    const idx = list.indexOf(voterId);
    if (idx >= 0) {
      store.skillStars[skillId] = list.filter((v) => v !== voterId);
      flush();
      return false;
    }
    store.skillStars[skillId] = [...list, voterId];
    flush();
    return true;
  },

  // ---- skill comments --------------------------------------------------------
  listComments(skillId: string): SkillComment[] {
    return (store.skillComments[skillId] ?? []).sort((a, b) => a.createdAt - b.createdAt);
  },
  addComment(c: SkillComment) {
    store.skillComments[c.skillId] = [...(store.skillComments[c.skillId] ?? []), c];
    flush();
  },
  deleteComment(skillId: string, commentId: string) {
    store.skillComments[skillId] = (store.skillComments[skillId] ?? []).filter((c) => c.id !== commentId);
    flush();
  },
  getCommentCount(skillId: string): number {
    return (store.skillComments[skillId] ?? []).length;
  },

  // ---- version control -------------------------------------------------------
  allProviderBaseUrls(): Partial<Record<ProviderKind, string>> {
    return { ...store.providerBaseUrls };
  },
  listVersions(): AppVersion[] {
    return Object.values(store.versions)
      .filter((v) => !v.deletedAt)
      .sort((a, b) => b.createdAt - a.createdAt);
  },
  listDeletedVersions(): AppVersion[] {
    return Object.values(store.versions)
      .filter((v) => Boolean(v.deletedAt))
      .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  },
  getVersion(id: string): AppVersion | undefined {
    return store.versions[id];
  },
  addVersion(v: AppVersion) {
    store.versions[v.id] = v;
    flush();
  },
  updateVersion(id: string, updates: { label?: string; description?: string }) {
    const v = store.versions[id];
    if (!v) return;
    if (updates.label !== undefined && updates.label.trim()) v.label = updates.label.trim();
    if (updates.description !== undefined) v.description = updates.description || undefined;
    flush();
  },
  /** Soft-delete: move to trash (sets deletedAt, keeps data intact). */
  trashVersion(id: string) {
    const v = store.versions[id];
    if (v) { v.deletedAt = Date.now(); flush(); }
  },
  /** Restore from trash: clear deletedAt (does NOT apply snapshot to app state). */
  untrashVersion(id: string) {
    const v = store.versions[id];
    if (v) { delete v.deletedAt; flush(); }
  },
  /** Permanently erase a trashed version from storage. */
  permanentlyDeleteVersion(id: string) {
    delete store.versions[id];
    flush();
  },
  restoreVersion(id: string): boolean {
    const v = store.versions[id];
    if (!v) return false;
    const snap = v.snapshot as any;
    if (snap.settings != null) store.settings = snap.settings;
    if (snap.agentOverrides != null) store.agentOverrides = snap.agentOverrides;
    if (snap.providerBaseUrls != null) store.providerBaseUrls = snap.providerBaseUrls;
    if (snap.skills != null) store.skills = snap.skills;
    if (snap.memories != null) store.memories = snap.memories;
    if (snap.gateways != null) store.gateways = snap.gateways;
    if (snap.templates != null) store.templates = snap.templates;
    if (snap.customProviders != null) store.customProviders = snap.customProviders;
    if (snap.swarmWorkspaces != null) store.swarmWorkspaces = snap.swarmWorkspaces;
    if (snap.knowledgeNodes != null) store.knowledgeNodes = snap.knowledgeNodes;
    if (snap.knowledgeEdges != null) store.knowledgeEdges = snap.knowledgeEdges;
    flush();
    return true;
  },
};
