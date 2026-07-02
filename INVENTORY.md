# The Foundation — Application Inventory

A snapshot of everything wired into the app: AI providers, models, agent tools, outbound connectors, and the agent roster.

- **Generated:** 2026-06-27
- **Sources of truth:** [`server/src/providers/catalog.ts`](server/src/providers/catalog.ts), [`server/src/tools/index.ts`](server/src/tools/index.ts), [`server/src/settings.ts`](server/src/settings.ts), [`server/src/about.ts`](server/src/about.ts), [`_vendor_agency-agents/`](_vendor_agency-agents)

## At a glance

| Category | Count |
| --- | --- |
| Cloud providers (Settings → Providers) | 11 |
| Local provider (Ollama) | 1 |
| Cloud models (built-in catalog) | 61 |
| Curated local models (downloadable) | 21 |
| Agent tools | 12 |
| Connectors / gateways | 12 (6 live, 6 pending) |
| AI agents | 217 across 16 divisions |
| Developer releases shown in About ME | 4 |

---

## 0. Creator and release information

Configure and view this information under **Settings → About ME**.

| Capability | Source | Behavior |
| --- | --- | --- |
| Creator attribution | `server/src/about.ts` | Read-only application metadata for Ram Phoogat |
| Current developer version | `server/src/about.ts` | Semantic version shown separately from user snapshot tags |
| Developer changelog | `server/src/about.ts` | Four creator-maintained releases, newest first |
| GitHub stars, forks, issues | GitHub REST API via `GET /api/about` | Cached server-side for 10 minutes |
| GitHub contributors | GitHub REST API via `GET /api/about` | Top contributors with avatars and contribution counts |
| Repository selection | `FOUNDER_GITHUB_REPO=owner/repository` | Defaults to the documented `msitarzewski/agency-agents` upstream roster |

**Isolation guarantee:** About ME is informational. It does not call the user snapshot creation, restore, rename, trash, or deletion APIs.

---

## 1. Providers

Bring-your-own-key. Each provider is called via its native streaming API; adding a key routes any agent or model to it. Configure under **Settings → Providers**.

| Provider | Label | Default Base URL | Models |
| --- | --- | --- | --- |
| `anthropic` | Anthropic | `https://api.anthropic.com` | 3 |
| `openai` | OpenAI | `https://api.openai.com/v1` | 4 |
| `google` | Google Gemini | `https://generativelanguage.googleapis.com/v1beta` | 2 |
| `xai` | xAI (Grok) | `https://api.x.ai/v1` | 3 |
| `mistral` | Mistral AI | `https://api.mistral.ai/v1` | 4 |
| `deepseek` | DeepSeek | `https://api.deepseek.com/v1` | 2 |
| `groq` | Groq | `https://api.groq.com/openai/v1` | 5 |
| `openrouter` | OpenRouter | `https://openrouter.ai/api/v1` | 15 |
| `nvidia` | NVIDIA NIM | `https://integrate.api.nvidia.com/v1` | 9 |
| `agent-router` | AgentRouter | `https://agentrouter.org/v1` | 10 |
| `zai` | Z.AI (Zhipu) | `https://api.z.ai/api/paas/v4` | 4 |
| `ollama` | Ollama (Local) | `http://localhost:11434/v1` | local (Settings → Local) |

**Notes**
- **AgentRouter** only accepts an allowlist of "official" clients. The app spoofs a Codex CLI header signature so a paid account works; toggle it via the `?` button on the AgentRouter card (`agentRouterSpoof`, default on). This may violate AgentRouter's ToS.
- **Z.AI** ships forward-looking model IDs (`glm-5.2`…) — make sure the IDs match what your plan actually serves.
- `openai-compat` exists internally as the generic OpenAI-compatible engine (used by OpenRouter, AgentRouter, etc.) but is no longer shown as its own card.

---

## 2. Models

### Cloud catalog (61 models)

**Anthropic**
- Claude Opus 4.8 — `claude-opus-4-8`
- Claude Sonnet 4.6 — `claude-sonnet-4-6`
- Claude Haiku 4.5 — `claude-haiku-4-5-20251001`

**OpenAI**
- GPT-4o — `gpt-4o`
- GPT-4o mini — `gpt-4o-mini`
- GPT-4.1 — `gpt-4.1`
- o4-mini — `o4-mini`

**Google Gemini**
- Gemini 2.5 Pro — `gemini-2.5-pro`
- Gemini 2.5 Flash — `gemini-2.5-flash`

**xAI (Grok)**
- Grok 3 — `grok-3`
- Grok 3 Mini — `grok-3-mini`
- Grok 2 — `grok-2-1212`

**Mistral AI**
- Mistral Large — `mistral-large-latest`
- Mistral Small — `mistral-small-latest`
- Codestral — `codestral-latest`
- Mistral NeMo — `mistral-nemo`

**DeepSeek**
- DeepSeek V3 — `deepseek-chat`
- DeepSeek R1 — `deepseek-reasoner`

**Groq**
- Llama 3.3 70B — `llama-3.3-70b-versatile`
- Llama 3.1 8B Instant — `llama-3.1-8b-instant`
- Llama 3.2 11B Vision — `llama-3.2-11b-vision-preview`
- Gemma 2 9B — `gemma2-9b-it`
- Mixtral 8×7B — `mixtral-8x7b-32768`

**OpenRouter** (unified gateway — 200+ models behind one key)
- GPT-4o — `openai/gpt-4o`
- GPT-4o Mini — `openai/gpt-4o-mini`
- o3 — `openai/o3`
- Claude Opus 4 — `anthropic/claude-opus-4`
- Claude Sonnet 4.5 — `anthropic/claude-sonnet-4-5`
- Claude Haiku 3.5 — `anthropic/claude-haiku-3-5`
- Gemini 2.5 Pro — `google/gemini-2.5-pro`
- Gemini 2.5 Flash — `google/gemini-2.5-flash`
- Llama 3.3 70B — `meta-llama/llama-3.3-70b-instruct`
- Llama 3.1 8B — `meta-llama/llama-3.1-8b-instruct`
- DeepSeek V3 — `deepseek/deepseek-chat`
- DeepSeek R1 — `deepseek/deepseek-r1`
- Mistral Large — `mistralai/mistral-large`
- Grok 3 — `x-ai/grok-3`
- Qwen 2.5 72B — `qwen/qwen-2.5-72b-instruct`

**NVIDIA NIM**
- Nemotron 70B — `nvidia/llama-3.1-nemotron-70b-instruct`
- Nemotron Super 49B — `nvidia/llama-3.3-nemotron-super-49b-v1`
- Nemotron Nano 8B — `nvidia/llama-3.1-nemotron-nano-8b-v1`
- Mistral NeMo 12B — `nvidia/mistral-nemo-12b-instruct`
- Llama 3.3 70B — `meta/llama-3.3-70b-instruct`
- Llama 3.1 8B — `meta/llama-3.1-8b-instruct`
- Mixtral 8×7B — `mistralai/mixtral-8x7b-instruct-v0.1`
- Qwen 2.5 72B — `qwen/qwen2.5-72b-instruct`
- DeepSeek R1 — `deepseek-ai/deepseek-r1`

**AgentRouter** (unified gateway to Anthropic, OpenAI, DeepSeek, Zhipu…)
- Claude Opus 4.6 — `claude-opus-4-6`
- Claude Opus 4.7 — `claude-opus-4-7`
- Claude Opus 4.8 — `claude-opus-4-8`
- Claude Sonnet 4.5 — `claude-sonnet-4-5`
- Claude Sonnet 4.6 — `claude-sonnet-4-6`
- DeepSeek V4 Flash — `deepseek-v4-flash`
- DeepSeek V4 Pro — `deepseek-v4-pro`
- GLM-5.1 — `glm-5.1`
- GPT-5.4 — `gpt-5.4`
- GPT-5.5 — `gpt-5.5`

**Z.AI (Zhipu)**
- GLM-5.2 — `glm-5.2`
- GLM-5 Turbo — `glm-5-turbo`
- GLM-4.7 — `glm-4.7`
- GLM-4.6V (Vision) — `glm-4.6v`

### Local models (Ollama)

21 curated, **free** models you can download and run entirely on your machine (no key, no tokens billed) — Qwen, Phi-4, DeepSeek-R1, Llama, Gemma, Mistral families. Managed under **Settings → Local**.

### Fusion mode (Chat)

The Chat page can **fuse** 2+ of the models above: it queries them in parallel and synthesizes their answers into one combined response. Configure which models to fuse in Chat → Config.

---

## 3. Agent Tools

Tools give agents real-time capabilities. Master switch + per-tool toggles under **Settings → Tools**; grant individual tools to an agent in the Roster editor.

| Tool | Key required | What it does |
| --- | --- | --- |
| `web_search` | Brave Search API key | Search the web; returns top-5 titles/URLs/descriptions. |
| `web_fetch` | — | Fetch a URL, strip HTML, return up to 8k chars of text. |
| `firecrawl_scrape` | Firecrawl API key | Scrape a URL into clean, LLM-ready Markdown (renders JS, strips nav/ads). |
| `code_exec` | — | Run sandboxed JavaScript (no FS/network inside). |
| `sandbox_exec` | E2B API key | Run Python, Node.js, packages, builds, and background servers in an isolated Ubuntu micro-VM. |
| `git_lifecycle` | E2B; GitHub token for private/write operations | Clone/init, branch, test, diff, commit, push, generate patches, and open pull requests. |
| `browser_control` | Optional Playwright storage state | Allowlisted Chromium navigation, semantic observation, clicks, forms, downloads, and screenshots. |
| `desktop_control` | E2B API key | Experimental isolated Linux GUI control with screenshots, OCR, mouse, and keyboard actions. |
| `gateway_send` | Connected gateway | Send through Slack, SMS/Twilio, Discord, Telegram, or Home Assistant using server-side secrets. |
| `read_file` | — | Read a file from the mission workspace. |
| `write_file` | — | Write a file to the mission workspace. |
| `http_request` | — | Make an arbitrary HTTP request to any URL/API. |

All external tool output is wrapped and scanned for prompt-injection patterns before reaching the model.

High-impact tools can be placed behind the durable HITL gatekeeper. The default policy covers file writes, arbitrary HTTP, Git, browser/desktop control, and `gateway_send`. Approval payloads are visible only to admins. Cross-division peer review is a separate opt-in reliability control with one bounded review/revision round.

---

## 4. Connectors / Gateways

Outbound channels that can deliver mission output or (for inbound ones) launch missions. Configured under **Gateways**.

| Connector | Status |
| --- | --- |
| Webhooks (inbound) | ✅ Live |
| Telegram | ✅ Live |
| Discord | ✅ Live |
| Slack | ✅ Live |
| SMS (Twilio) | ✅ Live |
| Home Assistant | ✅ Live |
| WhatsApp | ⏳ Adapter pending |
| Email (SMTP) | ⏳ Adapter pending |
| WeChat | ⏳ Adapter pending |
| Google (Gmail/Calendar/Drive) | ⏳ Adapter pending |
| Microsoft (Teams/Outlook) | ⏳ Adapter pending |
| Apple (Sign in / APNs) | ⏳ Adapter pending |

---

## 5. AI Agents

**217 agents across 16 divisions.** Each agent is a markdown file (YAML frontmatter + persona body) in [`_vendor_agency-agents/`](_vendor_agency-agents); founder edits are stored as overrides without touching the source files. Browse and edit them in the **Roster**.

| Division | Label | Agents |
| --- | --- | --- |
| `specialized` | Specialized | 53 |
| `marketing` | Marketing | 36 |
| `engineering` | Engineering | 33 |
| `gis` | GIS | 13 |
| `security` | Security | 10 |
| `design` | Design | 9 |
| `sales` | Sales | 9 |
| `testing` | Testing | 8 |
| `paid-media` | Paid Media | 7 |
| `project-management` | Project Management | 7 |
| `spatial-computing` | Spatial Computing | 6 |
| `support` | Support | 6 |
| `academic` | Academic | 5 |
| `finance` | Finance | 5 |
| `game-development` | Game Development | 5 |
| `product` | Product | 5 |
| **Total** | | **217** |

Agents are routed to models via **Settings → Models** (per-agent override → division default → global default). The planner / Chief of Staff defaults to `claude-opus-4-8`.
