import type { ModelInfo, ProviderKind } from "@founder/shared";

// Built-in model catalog with approximate USD/million-token pricing. Adjust to your contract.
// Users can route any agent or the planner to any of these (or add an OpenAI-compatible
// endpoint for local / OpenRouter / others).

export const MODEL_CATALOG: ModelInfo[] = [
  // Anthropic
  { id: "claude-opus-4-8",           label: "Claude Opus 4.8",       provider: "anthropic", contextWindow: 200000,  priceInPerM: 15,   priceOutPerM: 75  },
  { id: "claude-sonnet-4-6",         label: "Claude Sonnet 4.6",     provider: "anthropic", contextWindow: 200000,  priceInPerM: 3,    priceOutPerM: 15  },
  { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5",      provider: "anthropic", contextWindow: 200000,  priceInPerM: 1,    priceOutPerM: 5   },

  // OpenAI
  { id: "gpt-4o",                    label: "GPT-4o",                provider: "openai",    contextWindow: 128000,  priceInPerM: 2.5,  priceOutPerM: 10  },
  { id: "gpt-4o-mini",               label: "GPT-4o mini",           provider: "openai",    contextWindow: 128000,  priceInPerM: 0.15, priceOutPerM: 0.6 },
  { id: "gpt-4.1",                   label: "GPT-4.1",               provider: "openai",    contextWindow: 1000000, priceInPerM: 2,    priceOutPerM: 8   },
  { id: "o4-mini",                   label: "o4-mini",               provider: "openai",    contextWindow: 200000,  priceInPerM: 1.1,  priceOutPerM: 4.4 },

  // Google
  { id: "gemini-2.5-pro",            label: "Gemini 2.5 Pro",        provider: "google",    contextWindow: 1000000, priceInPerM: 1.25, priceOutPerM: 10  },
  { id: "gemini-2.5-flash",          label: "Gemini 2.5 Flash",      provider: "google",    contextWindow: 1000000, priceInPerM: 0.3,  priceOutPerM: 2.5 },

  // xAI (Grok)
  { id: "grok-3",                    label: "Grok 3",                provider: "xai",       contextWindow: 131072,  priceInPerM: 3,    priceOutPerM: 15  },
  { id: "grok-3-mini",               label: "Grok 3 Mini",           provider: "xai",       contextWindow: 131072,  priceInPerM: 0.3,  priceOutPerM: 0.5 },
  { id: "grok-2-1212",               label: "Grok 2",                provider: "xai",       contextWindow: 131072,  priceInPerM: 2,    priceOutPerM: 10  },

  // Mistral AI
  { id: "mistral-large-latest",      label: "Mistral Large",         provider: "mistral",   contextWindow: 131072,  priceInPerM: 2,    priceOutPerM: 6   },
  { id: "mistral-small-latest",      label: "Mistral Small",         provider: "mistral",   contextWindow: 131072,  priceInPerM: 0.1,  priceOutPerM: 0.3 },
  { id: "codestral-latest",          label: "Codestral",             provider: "mistral",   contextWindow: 256000,  priceInPerM: 0.3,  priceOutPerM: 0.9 },
  { id: "mistral-nemo",              label: "Mistral NeMo",          provider: "mistral",   contextWindow: 131072,  priceInPerM: 0.15, priceOutPerM: 0.15},

  // DeepSeek
  { id: "deepseek-chat",             label: "DeepSeek V3",           provider: "deepseek",  contextWindow: 65536,   priceInPerM: 0.27, priceOutPerM: 1.1 },
  { id: "deepseek-reasoner",         label: "DeepSeek R1",           provider: "deepseek",  contextWindow: 65536,   priceInPerM: 0.55, priceOutPerM: 2.19},

  // Groq (ultra-fast inference)
  { id: "llama-3.3-70b-versatile",   label: "Llama 3.3 70B",         provider: "groq",         contextWindow: 128000,  priceInPerM: 0.59, priceOutPerM: 0.79},
  { id: "llama-3.1-8b-instant",      label: "Llama 3.1 8B Instant",  provider: "groq",         contextWindow: 131072,  priceInPerM: 0.05, priceOutPerM: 0.08},
  { id: "llama-3.2-11b-vision-preview", label: "Llama 3.2 11B Vision", provider: "groq",       contextWindow: 131072,  priceInPerM: 0.18, priceOutPerM: 0.18},
  { id: "gemma2-9b-it",              label: "Gemma 2 9B (Groq)",     provider: "groq",         contextWindow: 8192,    priceInPerM: 0.2,  priceOutPerM: 0.2 },
  { id: "mixtral-8x7b-32768",        label: "Mixtral 8×7B",          provider: "groq",         contextWindow: 32768,   priceInPerM: 0.24, priceOutPerM: 0.24},

  // OpenRouter — unified gateway, access 200+ models with one key
  { id: "openai/gpt-4o",                       label: "GPT-4o (OpenRouter)",           provider: "openrouter", contextWindow: 128000,  priceInPerM: 2.5,  priceOutPerM: 10   },
  { id: "openai/gpt-4o-mini",                  label: "GPT-4o Mini (OpenRouter)",      provider: "openrouter", contextWindow: 128000,  priceInPerM: 0.15, priceOutPerM: 0.6  },
  { id: "openai/o3",                            label: "o3 (OpenRouter)",               provider: "openrouter", contextWindow: 200000,  priceInPerM: 10,   priceOutPerM: 40   },
  { id: "anthropic/claude-opus-4",             label: "Claude Opus 4 (OpenRouter)",    provider: "openrouter", contextWindow: 200000,  priceInPerM: 15,   priceOutPerM: 75   },
  { id: "anthropic/claude-sonnet-4-5",         label: "Claude Sonnet 4.5 (OpenRouter)",provider: "openrouter", contextWindow: 200000,  priceInPerM: 3,    priceOutPerM: 15   },
  { id: "anthropic/claude-haiku-3-5",          label: "Claude Haiku 3.5 (OpenRouter)", provider: "openrouter", contextWindow: 200000,  priceInPerM: 0.8,  priceOutPerM: 4    },
  { id: "google/gemini-2.5-pro",               label: "Gemini 2.5 Pro (OpenRouter)",   provider: "openrouter", contextWindow: 1000000, priceInPerM: 1.25, priceOutPerM: 10   },
  { id: "google/gemini-2.5-flash",             label: "Gemini 2.5 Flash (OpenRouter)", provider: "openrouter", contextWindow: 1000000, priceInPerM: 0.15, priceOutPerM: 0.6  },
  { id: "meta-llama/llama-3.3-70b-instruct",   label: "Llama 3.3 70B (OpenRouter)",   provider: "openrouter", contextWindow: 128000,  priceInPerM: 0.12, priceOutPerM: 0.3  },
  { id: "meta-llama/llama-3.1-8b-instruct",    label: "Llama 3.1 8B (OpenRouter)",    provider: "openrouter", contextWindow: 131072,  priceInPerM: 0.02, priceOutPerM: 0.02 },
  { id: "deepseek/deepseek-chat",               label: "DeepSeek V3 (OpenRouter)",     provider: "openrouter", contextWindow: 65536,   priceInPerM: 0.14, priceOutPerM: 0.28 },
  { id: "deepseek/deepseek-r1",                 label: "DeepSeek R1 (OpenRouter)",     provider: "openrouter", contextWindow: 65536,   priceInPerM: 0.55, priceOutPerM: 2.19 },
  { id: "mistralai/mistral-large",              label: "Mistral Large (OpenRouter)",   provider: "openrouter", contextWindow: 131072,  priceInPerM: 2,    priceOutPerM: 6    },
  { id: "x-ai/grok-3",                          label: "Grok 3 (OpenRouter)",          provider: "openrouter", contextWindow: 131072,  priceInPerM: 3,    priceOutPerM: 15   },
  { id: "qwen/qwen-2.5-72b-instruct",           label: "Qwen 2.5 72B (OpenRouter)",   provider: "openrouter", contextWindow: 131072,  priceInPerM: 0.13, priceOutPerM: 0.4  },

  // Z.AI (Zhipu AI) — GLM series, OpenAI-compatible
  { id: "glm-5.2",                    label: "GLM-5.2",               provider: "zai",       contextWindow: 1000000, priceInPerM: 1.5,  priceOutPerM: 4.0 },
  { id: "glm-5-turbo",                label: "GLM-5 Turbo",           provider: "zai",       contextWindow: 200000,  priceInPerM: 0.3,  priceOutPerM: 0.9 },
  { id: "glm-4.7",                    label: "GLM-4.7",               provider: "zai",       contextWindow: 128000,  priceInPerM: 0.5,  priceOutPerM: 1.5 },
  { id: "glm-4.6v",                   label: "GLM-4.6V (Vision)",     provider: "zai",       contextWindow: 128000,  priceInPerM: 0.5,  priceOutPerM: 1.5 },

  // NVIDIA NIM — OpenAI-compatible inference on NVIDIA's cloud GPUs
  { id: "nvidia/llama-3.1-nemotron-70b-instruct",  label: "Nemotron 70B",              provider: "nvidia", contextWindow: 131072,  priceInPerM: 0.35, priceOutPerM: 0.40 },
  { id: "nvidia/llama-3.3-nemotron-super-49b-v1",  label: "Nemotron Super 49B",        provider: "nvidia", contextWindow: 131072,  priceInPerM: 0.30, priceOutPerM: 0.35 },
  { id: "nvidia/llama-3.1-nemotron-nano-8b-v1",    label: "Nemotron Nano 8B",          provider: "nvidia", contextWindow: 131072,  priceInPerM: 0.05, priceOutPerM: 0.10 },
  { id: "nvidia/mistral-nemo-12b-instruct",         label: "Mistral NeMo 12B (NVIDIA)", provider: "nvidia", contextWindow: 128000,  priceInPerM: 0.15, priceOutPerM: 0.15 },
  { id: "meta/llama-3.3-70b-instruct",              label: "Llama 3.3 70B (NVIDIA)",   provider: "nvidia", contextWindow: 131072,  priceInPerM: 0.23, priceOutPerM: 0.42 },
  { id: "meta/llama-3.1-8b-instruct",               label: "Llama 3.1 8B (NVIDIA)",    provider: "nvidia", contextWindow: 131072,  priceInPerM: 0.03, priceOutPerM: 0.05 },
  { id: "mistralai/mixtral-8x7b-instruct-v0.1",     label: "Mixtral 8×7B (NVIDIA)",    provider: "nvidia", contextWindow: 32768,   priceInPerM: 0.24, priceOutPerM: 0.24 },
  { id: "qwen/qwen2.5-72b-instruct",                label: "Qwen 2.5 72B (NVIDIA)",    provider: "nvidia", contextWindow: 131072,  priceInPerM: 0.30, priceOutPerM: 0.30 },
  { id: "deepseek-ai/deepseek-r1",                  label: "DeepSeek R1 (NVIDIA)",     provider: "nvidia", contextWindow: 65536,   priceInPerM: 0.55, priceOutPerM: 2.19 },

  // AgentRouter — unified gateway to Anthropic, OpenAI, DeepSeek, Zhipu AI and more
  { id: "claude-opus-4-6",           label: "Claude Opus 4.6",        provider: "agent-router", contextWindow: 200000,  priceInPerM: 15,   priceOutPerM: 75  },
  { id: "claude-opus-4-7",           label: "Claude Opus 4.7",        provider: "agent-router", contextWindow: 200000,  priceInPerM: 15,   priceOutPerM: 75  },
  { id: "claude-opus-4-8",           label: "Claude Opus 4.8",        provider: "agent-router", contextWindow: 200000,  priceInPerM: 15,   priceOutPerM: 75  },
  { id: "claude-sonnet-4-5",         label: "Claude Sonnet 4.5",      provider: "agent-router", contextWindow: 200000,  priceInPerM: 3,    priceOutPerM: 15  },
  { id: "claude-sonnet-4-6",         label: "Claude Sonnet 4.6",      provider: "agent-router", contextWindow: 200000,  priceInPerM: 3,    priceOutPerM: 15  },
  { id: "deepseek-v4-flash",         label: "DeepSeek V4 Flash",      provider: "agent-router", contextWindow: 65536,   priceInPerM: 0.1,  priceOutPerM: 0.3 },
  { id: "deepseek-v4-pro",           label: "DeepSeek V4 Pro",        provider: "agent-router", contextWindow: 65536,   priceInPerM: 0.27, priceOutPerM: 1.1 },
  { id: "glm-5.1",                   label: "GLM-5.1 (Zhipu AI)",     provider: "agent-router", contextWindow: 128000,  priceInPerM: 0.5,  priceOutPerM: 1.5 },
  { id: "gpt-5.4",                   label: "GPT-5.4",                provider: "agent-router", contextWindow: 128000,  priceInPerM: 2.5,  priceOutPerM: 10  },
  { id: "gpt-5.5",                   label: "GPT-5.5",                provider: "agent-router", contextWindow: 128000,  priceInPerM: 2.5,  priceOutPerM: 10  },
];

const byId = new Map(MODEL_CATALOG.map((m) => [m.id, m]));

// Runtime cache for installed Ollama models — populated at startup and on pull completion.
const localCache = new Map<string, ModelInfo>();

// Runtime cache for user-defined custom providers — populated at startup and on creation.
const customCache = new Map<string, ModelInfo[]>();

export function registerLocalModel(id: string, name: string, contextWindow: number): void {
  localCache.set(id, { id, label: `${name} (Local)`, provider: "ollama", contextWindow, priceInPerM: 0, priceOutPerM: 0 });
}

export function unregisterLocalModel(id: string): void {
  localCache.delete(id);
}

export function registerCustomProvider(kind: string, models: ModelInfo[]): void {
  customCache.set(kind, models);
}

export function unregisterCustomProvider(kind: string): void {
  customCache.delete(kind);
}

export function modelInfo(id: string): ModelInfo | undefined {
  if (byId.has(id)) return byId.get(id);
  const local = localCache.get(id);
  if (local) return local;
  for (const models of customCache.values()) {
    const m = models.find((m) => m.id === id);
    if (m) return m;
  }
  return undefined;
}

/** Full model list: cloud catalog + installed local Ollama models + user-defined custom providers. */
export function allModels(): ModelInfo[] {
  const custom = [...customCache.values()].flat();
  return [...MODEL_CATALOG, ...localCache.values(), ...custom];
}

export function modelsForProvider(kind: string): ModelInfo[] {
  if (kind === "ollama") return [...localCache.values()];
  const custom = customCache.get(kind);
  if (custom) return custom;
  return MODEL_CATALOG.filter((m) => m.provider === kind);
}

export function estimateCost(modelId: string, tokensIn: number, tokensOut: number): number {
  const m = modelInfo(modelId);
  if (!m) return 0;
  return (tokensIn * m.priceInPerM + tokensOut * m.priceOutPerM) / 1_000_000;
}

export const PROVIDER_LABELS: Record<string, string> = {
  anthropic:      "Anthropic",
  openai:         "OpenAI",
  google:         "Google Gemini",
  xai:            "xAI (Grok)",
  mistral:        "Mistral AI",
  deepseek:       "DeepSeek",
  groq:           "Groq",
  openrouter:     "OpenRouter",
  "openai-compat":"OpenAI-compatible",
  "agent-router": "AgentRouter",
  zai:            "Z.AI (Zhipu)",
  nvidia:         "NVIDIA NIM",
  ollama:         "Ollama (Local)",
};

export const DEFAULT_BASE_URLS: Record<string, string> = {
  anthropic:      "https://api.anthropic.com",
  openai:         "https://api.openai.com/v1",
  google:         "https://generativelanguage.googleapis.com/v1beta",
  xai:            "https://api.x.ai/v1",
  mistral:        "https://api.mistral.ai/v1",
  deepseek:       "https://api.deepseek.com/v1",
  groq:           "https://api.groq.com/openai/v1",
  openrouter:     "https://openrouter.ai/api/v1",
  "openai-compat":"https://openrouter.ai/api/v1",
  "agent-router": "https://agentrouter.org/v1",
  zai:            "https://api.z.ai/api/paas/v4",
  nvidia:         "https://integrate.api.nvidia.com/v1",
  ollama:         "http://localhost:11434/v1",
};

// Curated Ollama model catalog — shown in Settings → Local tab.
export const OLLAMA_CURATED: Array<{
  id: string; name: string; family: string; params: string;
  sizeGb: number; contextWindow: number; description: string; tags: string[];
}> = [
  { id: "llama3.2:1b",       name: "Llama 3.2 1B",        family: "LLaMA",    params: "1B",   sizeGb: 1.3,  contextWindow: 131072, description: "Meta's ultra-compact Llama. Good for constrained hardware.", tags: ["general", "tiny", "fast"] },
  { id: "llama3.2:3b",       name: "Llama 3.2 3B",        family: "LLaMA",    params: "3B",   sizeGb: 2.0,  contextWindow: 131072, description: "Recommended starting point. Strong balance of speed and capability.", tags: ["general", "balanced"] },
  { id: "llama3.1:8b",       name: "Llama 3.1 8B",        family: "LLaMA",    params: "8B",   sizeGb: 4.7,  contextWindow: 128000, description: "Strong all-purpose model with 128K context window.", tags: ["general", "capable", "long-context"] },
  { id: "llama3.3:70b",      name: "Llama 3.3 70B",       family: "LLaMA",    params: "70B",  sizeGb: 43.0, contextWindow: 128000, description: "Near-frontier performance. Requires high-end GPU (48GB+ VRAM).", tags: ["general", "powerful", "gpu-heavy"] },
  { id: "qwen2.5:0.5b",      name: "Qwen 2.5 0.5B",       family: "Qwen",     params: "0.5B", sizeGb: 0.4,  contextWindow: 32768,  description: "Alibaba's smallest Qwen. Extremely lightweight for edge deployment.", tags: ["tiny", "fast", "edge"] },
  { id: "qwen2.5:1.5b",      name: "Qwen 2.5 1.5B",       family: "Qwen",     params: "1.5B", sizeGb: 1.0,  contextWindow: 32768,  description: "Strong coding and math in a 1.5B package.", tags: ["coding", "math", "compact"] },
  { id: "qwen2.5:7b",        name: "Qwen 2.5 7B",         family: "Qwen",     params: "7B",   sizeGb: 4.7,  contextWindow: 131072, description: "Top-tier 7B for coding, math, and long-form reasoning.", tags: ["coding", "reasoning", "balanced"] },
  { id: "qwen2.5:14b",       name: "Qwen 2.5 14B",        family: "Qwen",     params: "14B",  sizeGb: 9.0,  contextWindow: 131072, description: "Highly capable coding, analysis, and long-form writing.", tags: ["coding", "reasoning", "capable"] },
  { id: "phi4:14b",          name: "Phi 4 14B",            family: "Phi",      params: "14B",  sizeGb: 9.1,  contextWindow: 16384,  description: "Microsoft's Phi-4: punches above its weight on reasoning tasks.", tags: ["reasoning", "efficient", "microsoft"] },
  { id: "phi4-mini:3.8b",    name: "Phi 4 Mini 3.8B",     family: "Phi",      params: "3.8B", sizeGb: 2.5,  contextWindow: 16384,  description: "Compact reasoning model with great quality-to-size ratio.", tags: ["reasoning", "compact", "microsoft"] },
  { id: "gemma2:2b",         name: "Gemma 2 2B",           family: "Gemma",    params: "2B",   sizeGb: 1.6,  contextWindow: 8192,   description: "Google's efficient 2B model, ideal for embedded use.", tags: ["compact", "google"] },
  { id: "gemma2:9b",         name: "Gemma 2 9B",           family: "Gemma",    params: "9B",   sizeGb: 5.5,  contextWindow: 8192,   description: "Highly competitive 9B from Google — strong benchmark performance.", tags: ["general", "google", "capable"] },
  { id: "mistral:7b",        name: "Mistral 7B",           family: "Mistral",  params: "7B",   sizeGb: 4.1,  contextWindow: 32768,  description: "Fast European model with excellent instruction following.", tags: ["general", "fast", "european"] },
  { id: "mistral-nemo:12b",  name: "Mistral NeMo 12B",    family: "Mistral",  params: "12B",  sizeGb: 7.1,  contextWindow: 128000, description: "12B with 128K context. Mistral × NVIDIA collaboration.", tags: ["general", "long-context"] },
  { id: "deepseek-r1:1.5b",  name: "DeepSeek R1 1.5B",    family: "DeepSeek", params: "1.5B", sizeGb: 1.1,  contextWindow: 65536,  description: "Tiny reasoning model with chain-of-thought capabilities.", tags: ["reasoning", "cot", "tiny"] },
  { id: "deepseek-r1:7b",    name: "DeepSeek R1 7B",      family: "DeepSeek", params: "7B",   sizeGb: 4.7,  contextWindow: 131072, description: "Strong reasoning and math with extended thinking support.", tags: ["reasoning", "math", "cot"] },
  { id: "deepseek-r1:14b",   name: "DeepSeek R1 14B",     family: "DeepSeek", params: "14B",  sizeGb: 9.0,  contextWindow: 131072, description: "Near-frontier reasoning quality. Top open-weights model.", tags: ["reasoning", "math", "powerful"] },
  { id: "codellama:7b",      name: "Code Llama 7B",        family: "Code",     params: "7B",   sizeGb: 3.8,  contextWindow: 100000, description: "Meta's code-specialized Llama with fill-in-the-middle.", tags: ["coding", "meta"] },
  { id: "codegemma:7b",      name: "CodeGemma 7B",         family: "Code",     params: "7B",   sizeGb: 5.0,  contextWindow: 8192,   description: "Google's code-focused Gemma variant.", tags: ["coding", "google"] },
  { id: "nomic-embed-text",  name: "Nomic Embed Text",     family: "Embed",    params: "137M", sizeGb: 0.3,  contextWindow: 8192,   description: "High-quality embeddings for local RAG, semantic search, and memory.", tags: ["embedding", "rag", "tiny"] },
];
