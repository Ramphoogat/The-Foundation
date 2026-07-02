import type {
  Settings,
  ProviderPublic,
  ProviderKind,
  Skill,
  Gateway,
  GatewayPlatform,
} from "@founder/shared";
import { config } from "./config.js";
import { dbo } from "./db.js";
import { PROVIDER_LABELS, modelsForProvider, DEFAULT_BASE_URLS, registerLocalModel, registerCustomProvider } from "./providers/catalog.js";

const DEFAULT_SETTINGS: Settings = {
  plannerModel: "claude-opus-4-8",
  defaultModel: "claude-opus-4-8",
  agentModels: {},
  divisionModels: {},
  missionBudgetUsd: config.missionBudgetUsd,
  handoffDelayMs: 900,
  toolsEnabled: false,
  webSearchEnabled: true,
  webFetchEnabled: true,
  firecrawlEnabled: true,
  sandboxExecEnabled: false,
  gitLifecycleEnabled: false,
  browserControlEnabled: false,
  browserAllowedHosts: "",
  desktopControlEnabled: false,
  hitlEnabled: false,
  hitlTools: "write_file,http_request,git_lifecycle,browser_control,desktop_control,gateway_send",
  hitlTimeoutMinutes: 30,
  peerReviewEnabled: false,
  peerReviewDivisions: "testing,security,finance",
  agentRouterSpoof: true,
  graphRagEnabled: false,
  memoryBackend: "local",
};

export const ALL_PROVIDERS: ProviderKind[] = [
  "anthropic", "openai", "google", "xai", "mistral", "deepseek", "groq", "openrouter", "nvidia", "agent-router", "zai",
];

export function bootstrap() {
  if (!dbo.getSettings()) dbo.setSettings(DEFAULT_SETTINGS);

  // If a previous boot auto-injected the environment key, clear it so the provider
  // shows "no key" until the user explicitly saves one through the UI.
  if (config.apiKey && dbo.getProviderKey("anthropic") === config.apiKey) {
    dbo.setProviderKey("anthropic", null);
  }

  if (dbo.listSkills().length === 0) SEED_SKILLS.forEach((s) => dbo.upsertSkill(s));
  if (dbo.listGateways().length === 0) SEED_GATEWAYS.forEach((g) => dbo.upsertGateway(g));
  removeDeprecatedGateways();
  reconcileGateways();
  reconcileSkills();

  // Ensure at least one session (workspace) exists.
  if (dbo.listSessions().length === 0) {
    dbo.addSession({ id: "default", name: "My Agency", createdAt: Date.now() });
  }

  // Re-register any installed Ollama models into the runtime catalog cache.
  for (const m of dbo.listLocalModels()) {
    if (m.installed) registerLocalModel(m.id, m.name, m.contextWindow);
  }

  // Re-register user-defined custom providers into the runtime catalog cache.
  for (const cp of dbo.listCustomProviders()) {
    registerCustomProvider(cp.kind, cp.models.map((m) => ({ ...m, provider: cp.kind })));
  }
}

export function getSettings(): Settings {
  const stored = dbo.getSettings();
  if (!stored) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    agentModels: stored.agentModels ?? {},
    divisionModels: stored.divisionModels ?? {},
  };
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch };
  dbo.setSettings(next);
  return next;
}

/** Model an agent should run on: per-agent override → division default → global default. */
export function modelForAgent(agentId: string, divisionId?: string): string {
  const s = getSettings();
  if (s.agentModels[agentId]) return s.agentModels[agentId];
  if (divisionId && s.divisionModels?.[divisionId]) return s.divisionModels[divisionId];
  return s.defaultModel;
}

function maskKey(key: string): string {
  if (key.length <= 8) return "•".repeat(key.length);
  // Show first 6 chars + bullets + last 4 chars: "sk-ant-••••••••••••ab12"
  const tail = key.slice(-4);
  const head = key.slice(0, 6);
  const dots = "•".repeat(Math.max(4, key.length - 10));
  return `${head}${dots}${tail}`;
}

export function publicProviders(): ProviderPublic[] {
  const builtIn = ALL_PROVIDERS.map((kind) => {
    const raw = dbo.getProviderKey(kind);
    return {
      kind,
      label: PROVIDER_LABELS[kind],
      baseUrl: dbo.getProviderBaseUrl(kind) || DEFAULT_BASE_URLS[kind],
      hasKey: Boolean(raw),
      maskedKey: raw ? maskKey(raw) : undefined,
      models: modelsForProvider(kind),
    };
  });

  const custom = dbo.listCustomProviders().map((cp) => {
    const raw = cp.apiKey;
    return {
      kind: cp.kind,
      label: cp.label,
      baseUrl: cp.baseUrl,
      hasKey: Boolean(raw),
      maskedKey: raw ? maskKey(raw) : undefined,
      models: cp.models.map((m) => ({ ...m, provider: cp.kind })),
      isCustom: true as const,
    };
  });

  return [...builtIn, ...custom];
}


// ---- seed data -------------------------------------------------------------

const SEED_SKILLS: Skill[] = [
  {
    id: "web-research",
    name: "Web Research",
    description: "Structured research method: triangulate sources, cite, summarize tradeoffs.",
    category: "Knowledge",
    tags: ["research", "citations", "rigor"],
    instructions:
      "When researching, gather 3+ independent sources, note disagreements explicitly, and cite each claim. Prefer primary sources.",
    installed: true,
  },
  {
    id: "brand-voice",
    name: "Brand Voice",
    description: "Keep all copy in a consistent, defined brand voice.",
    category: "Marketing",
    tags: ["copy", "tone", "branding"],
    instructions:
      "Write in a confident, warm, concise brand voice. Avoid jargon and hype. Lead with the customer benefit.",
    installed: false,
  },
  {
    id: "a11y-first",
    name: "Accessibility-First",
    description: "Hold all UI/design output to WCAG 2.1 AA.",
    category: "Design",
    tags: ["accessibility", "wcag", "ui"],
    instructions:
      "Every UI deliverable must meet WCAG 2.1 AA: semantic structure, color contrast ≥ 4.5:1, keyboard support, and visible focus.",
    installed: true,
  },
  {
    id: "secure-by-default",
    name: "Secure by Default",
    description: "Apply a threat-model lens to engineering deliverables.",
    category: "Security",
    tags: ["stride", "threat-model", "engineering"],
    instructions:
      "For any system you design or build, enumerate the top threats (STRIDE), validate inputs, and never log secrets.",
    installed: false,
  },
  {
    id: "test-coverage",
    name: "Test Coverage",
    description: "Ship code with meaningful tests.",
    category: "Engineering",
    tags: ["testing", "quality", "code"],
    instructions:
      "Accompany code with unit tests for the critical paths and at least one edge case. State what is NOT covered.",
    installed: false,
  },
  {
    id: "concise-output",
    name: "Concise Output",
    description: "Bias toward tight, skimmable deliverables.",
    category: "General",
    tags: ["concise", "format"],
    instructions: "Be concise. Use short paragraphs, bullets, and clear headings. Cut filler.",
    installed: true,
  },
];

/** Backfill `tags` on already-persisted seed skills that pre-date the field. */
export function reconcileSkills() {
  const byId = new Map(SEED_SKILLS.map((s) => [s.id, s]));
  for (const stored of dbo.listSkills()) {
    const seed = byId.get(stored.id);
    if (seed && (!stored.tags || stored.tags.length === 0)) {
      stored.tags = seed.tags;
      dbo.upsertSkill(stored);
    }
  }
}

function gw(
  platform: GatewayPlatform,
  label: string,
  hint: string,
  functional = false,
): Gateway {
  return { platform, label, status: "disconnected", functional, config: {}, hint };
}

const SEED_GATEWAYS: Gateway[] = [
  gw("webhook", "Webhooks", "Inbound HTTP — live. POST {\"desire\":\"…\"} to /api/gateways/webhook/:token to launch a mission.", true),
  gw("telegram", "Telegram", "Bot token from @BotFather + chat ID. Live — sends via the Bot API.", true),
  gw("whatsapp", "WhatsApp", "WhatsApp Cloud API phone-number id + token. Adapter pending."),
  gw("discord", "Discord", "Bot token + channel id. Live — posts via the Discord API.", true),
  gw("slack", "Slack", "Bot token (xoxb-…) + channel. Live — posts via chat.postMessage.", true),
  gw("email", "Email", "SMTP host/user/pass or provider API. Adapter pending."),
  gw("sms", "SMS", "Twilio SID/token + from/to numbers. Live — sends via Twilio.", true),
  gw("wechat", "WeChat", "Official Account app id/secret. Adapter pending."),
  gw("home-assistant", "Home Assistant", "Long-lived token + base URL. Live — calls notify.notify.", true),
];

// Remove deprecated platforms that were removed from the product
const REMOVED_GATEWAYS = ["google", "microsoft", "apple"];
export function removeDeprecatedGateways() {
  for (const p of REMOVED_GATEWAYS) {
    if (dbo.getGateway(p)) dbo.deleteGateway(p);
  }
}

/** Keep `functional`/hint in sync with the code even for already-persisted gateways. */
export function reconcileGateways() {
  for (const seed of SEED_GATEWAYS) {
    const existing = dbo.getGateway(seed.platform);
    if (existing) {
      existing.functional = seed.functional;
      existing.hint = seed.hint;
      dbo.upsertGateway(existing);
    }
  }
}
