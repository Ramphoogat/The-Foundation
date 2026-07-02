# The Founder — Build Progress

> AI agency command deck. You are the Founder. Your crew is 217 AI agents across 16 divisions. You dispatch missions; they plan, execute, and deliver.

---

## Recent Changes (2026-06-27)

- **About ME Settings tab** — added a ninth Settings tab with creator attribution for Ram Phoogat, current developer release, live GitHub statistics, top contributors, and the complete creator-maintained changelog
- **Developer release system** — added read-only semantic application releases in `server/src/about.ts`; this system is intentionally separate from the user-facing Version Control snapshots and cannot create, restore, rename, trash, or delete workspace state
- **GitHub contribution API** — added `GET /api/about`, a 10-minute server cache, optional use of the saved GitHub tool token, and `FOUNDER_GITHUB_REPO=owner/repository`; the documented `msitarzewski/agency-agents` specialist roster is the truthful default source
- **About API contract** — added `AboutInfo`, `DeveloperRelease`, `GitHubProjectStats`, and `GitHubContributor` shared types plus the typed `api.about()` frontend client
- **Settings navigation polish** — switching Settings tabs now resets the page scroll position so each panel opens below the sticky tab bar
- **About visual QA** — verified the 1660×953 reference viewport and 1024×768 compact desktop layout; TypeScript and Vite production builds pass with no runtime console errors
- **Version Control tab** — new Settings tab (Settings → Version Control) that snapshots the entire app state (settings, agent overrides, provider base URLs, skills, memories, gateways, templates, custom providers, swarm workspaces, knowledge graph) as a named version; no API keys or secrets are ever included in the snapshot
- **Versioning data model** — `AppVersion` type in shared package: auto-assigned immutable `tag` (v.0, v.1, …), user-editable `label`, optional `description`, `createdAt`, `deletedAt` (soft-delete), and `snapshot`; five new REST routes (`GET/POST /api/versions`, `PUT/DELETE /api/versions/:id`, `POST /api/versions/:id/restore`); stored in `founder.json`
- **Soft-delete / Recycle Bin** — deleting a version moves it to a trash bucket (sets `deletedAt`) rather than permanently erasing it; Recycle Bin card auto-appears inside the Version Control tab when trash is non-empty; collapsed by default (chevron toggle); each trashed entry shows tag, name, deleted date, snapshot health audit, Restore (untrash) and Permanently Delete buttons
- **Snapshot health audit** — client-side `auditSnapshot()` scans each trashed version for missing `settings`, `plannerModel`, `defaultModel`, `skills`, and `gateway` blocks and renders an inline warning panel listing exactly what's absent; intact fields are always applied on restore even if some are missing
- **Nav bar version chip** — active version tag (`v.0`) displayed as a gold pill chip immediately to the right of the Core button; chip disappears automatically when no active versions exist or the last one is deleted (navbar calls `refreshLatestVersion()` via `onChanged()`); hover opens a tooltip showing tag, custom name, description, and creation date
- **Active version tracking** — `localStorage.setItem("founder.active-version-id", id)` set on save and restore; `refreshLatestVersion()` in App.tsx resolves the pinned ID from the version list (falls back to the most-recent version if the pinned ID is gone)
- **Restore modal** — shows tag badge + name + description of the target version, danger warning, Cancel / Yes restore buttons; re-registers custom providers in the runtime catalog after state is applied
- **Notification deduplication** — `Welcome to The Foundation` toast now fires at most once per browser session (`sessionStorage` guard); on every boot, existing duplicate welcome entries are pruned from `founder.notifications` in localStorage so historical pile-up is cleared automatically
- **MIT License** — `LICENSE.md` added at repo root; copyright 2026 Ram Phoogat

---

## Recent Changes (2026-06-22)

- **Fusion Mode** — Chat page queries 2+ models in parallel via `POST /api/chat/fusion`; per-model result cards stream in as they arrive; a synthesis LLM call combines all into one unified answer with accent-bordered display; Zap icon toggle + provider-grouped model checklist stored in localStorage
- **Provider engine hardening** — stripped trailing slashes from base URLs; gated `stream_options` to OpenAI/OpenRouter only; added `reasoning_content` / `reasoning` SSE field parsing for DeepSeek-R1 / GLM reasoning models; throws `ProviderError` if response is fully empty
- **AgentRouter client spoof** — AgentRouter allowlists only official clients; engine now spoofs Codex CLI headers (`user-agent: codex_cli_rs/0.101.0`) when `agentRouterSpoof` is on; `?` info button on the AgentRouter card in Settings explains the situation with a 4-point rationale, shows exact headers, and has an on/off toggle
- **Settings → Providers improvements** — "Models" button on each provider card opens a floating popover list (absolute positioned, click-outside closes); Test button has a per-model selector so any model can be tested; removed OpenAI-Compatible card (it's an internal engine only)
- **Z.AI (Zhipu) provider** — added as first-class provider with base URL `https://api.z.ai/api/paas/v4`; 4 GLM models in catalog
- **Firecrawl tool** — `firecrawl_scrape` tool using Firecrawl v1 REST API; renders JS, strips nav/ads, returns LLM-ready Markdown capped at 12k chars; key managed in Settings → Tools; gated on `firecrawlEnabled && dbo.hasToolKey("firecrawl")`
- **E2B Sandbox + Git Lifecycle + Browser + Desktop tools** — `sandbox_exec`, `git_lifecycle`, `browser_control`, `desktop_control` tool definitions wired; controlled by feature flags in Settings
- **Episodic Memory (Phase 1)** — extended `MemoryNote` with `tier`, `importance`, `autoGenerated`, `missionId`, `tags`; lexical relevance retriever (`retriever.ts`) with TF-IDF-style scoring, stop-words, recency decay; LLM memory extractor (`extractor.ts`) fires after every mission completion; executor retrieves top-8 relevant memories per task instead of loading all; planner gets prior mission context + high-importance memories; `POST /api/memories/search` endpoint
- **Memory UI rebuilt** — debounced search, tier filter chips with counts and color dots, scope filter, tier picker + importance slider in form, `MemoryCard` with tier badge + auto badge + importance bar + tags + mission provenance footer
- **INVENTORY.md** — created comprehensive snapshot of all providers, models, tools, connectors, and the 217-agent roster

---

## What We've Built

### Monorepo Structure

```
F:\the founder\
├── packages/shared/    — shared TypeScript types (the contract between server & UI)
├── server/src/         — Express backend, orchestrator, AI engine
└── ui/src/             — React + Vite frontend
```

---

### Backend (`server/`)

#### Core Infrastructure
- **Express API server** with CORS, JSON parsing, SSE event streaming
- **Single-file JSON database** (`data/founder.json`) — all state: missions, tasks, agents, settings, keys, gateways, memory, skills
- **SSE event bus** — real-time streaming to the UI for every mission/task/artifact event; no polling
- **Agent registry** — loads 217 agents from markdown persona files in `agents/`, with per-agent edit/restore support

#### Orchestrator
- **Planner** (`planner.ts`) — calls the planner model, produces strategy + crew + task graph
- **Mission lifecycle** (`missions.ts`) — create → planning → awaiting_approval → running → optional `waiting_for_approval` → completed/failed; `saveMissionAsTemplate()` + `createMissionFromTemplate()` skip planning for relaunches
- **Executor** (`executor.ts`) — runs tasks in dependency order, streams output, tracks cost/tokens per task; injects `consult_agent` tool when crew has 2+ members; custom `executeToolFn` router handles both built-in tools and inter-agent calls
- **Plan approval flow** — user can inspect the plan before execution starts; approve or reject
- **Runtime HITL gatekeeper** — configured high-impact tool calls persist an editable approval request and pause execution until an admin approves, rejects, or rewrites the payload; exact approvals can be consumed once after restart/retry
- **Cross-division consensus** — one budget-checked peer-review/revision round per task; Engineering prefers Testing; Fusion can run a bounded cross-model critique round before synthesis
- **Budget cap** — hard USD limit per mission; executor stops if exceeded
- **Task retry** (`POST /api/tasks/:id/retry`) — resets a failed/blocked task and all downstream blocked tasks, then re-runs only that sub-graph without touching already-completed tasks
- **Mission templates** (`GET/POST/DELETE /api/templates`) — save completed mission as a template; relaunch skips planning, goes straight to `awaiting_approval` with the saved crew and task graph

#### Providers & Models
| Provider | Auth Method | Status |
|---|---|---|
| Anthropic | `Authorization: Bearer` | ✅ Live |
| OpenAI | `Authorization: Bearer` | ✅ Live |
| Google Gemini | `Authorization: Bearer` | ✅ Live |
| xAI (Grok) | `Authorization: Bearer` | ✅ Live |
| Mistral AI | `Authorization: Bearer` | ✅ Live |
| DeepSeek | `Authorization: Bearer` | ✅ Live |
| Groq | `Authorization: Bearer` | ✅ Live |
| OpenRouter | `Authorization: Bearer` + Referer headers | ✅ Live |
| AgentRouter | Codex CLI header spoof | ✅ Live (see note) |
| NVIDIA NIM | `Authorization: Bearer` | ✅ Live |
| Z.AI (Zhipu) | `Authorization: Bearer` | ✅ Live |
| Ollama (local) | No auth | ✅ Live |

- **61 cloud models + 21 local Ollama models** in catalog with context window + USD/M token pricing
- **Provider routing** — per-agent model override, global default, planner model separate
- `safeFetch()` wrapper gives descriptive network error messages per provider
- **AgentRouter note** — AgentRouter only allows an allowlist of "official" clients (Codex CLI, Claude Code, etc.). The engine spoofs Codex CLI headers (`user-agent: codex_cli_rs/0.101.0`, `originator`, `version`) so a paid account works. Toggle via the `?` button on the AgentRouter card in Settings → Providers (`agentRouterSpoof`, default on). This may violate AgentRouter's ToS.
- **Engine fixes** — trailing slashes stripped from base URLs; `stream_options` only sent to OpenAI/OpenRouter (not AgentRouter, Z.AI, etc.); `reasoning_content` / `reasoning` SSE fields parsed for DeepSeek-R1 / GLM-R; empty-response guard throws a `ProviderError` if both `content` and `reasoning` are empty after a full stream

#### Settings API
- `GET/PUT /api/settings` — planner model, default model, per-agent overrides, budget cap, handoff delay
- `GET /api/settings/bundle` — providers + models + settings in one call
- `POST /api/providers/:kind` — save API key + base URL
- `GET /api/providers/:kind/key` — reveal raw key (for eye-icon in UI)
- `DELETE /api/providers/:kind/key` — remove a saved key

#### Skills
- Seed library (6 built-in: Accessibility-First, Brand Voice, Concise Output, Secure by Default, Test Coverage, Web Research)
- Install/uninstall per skill — installed skills are injected into every agent's system prompt
- Upload skill from `.md` file
- Import skill from remote URL (server fetches + parses markdown)
- Custom skills with full CRUD

#### Memory (Phase 1 — Episodic Memory)
- `MemoryTier = "episodic" | "semantic" | "procedural" | "preference"` type in shared package
- `MemoryNote` extended with `tier?`, `importance?` (0–1), `autoGenerated?`, `missionId?`, `tags?` — all optional, backward-compatible
- **Lexical relevance retriever** (`server/src/memory/retriever.ts`) — scores memories with TF-IDF-style word overlap (65%) + importance weight (25%) + exponential recency decay (10%, half-life ~30 days); stop-word filtered; no external deps, no vector DB
- **LLM memory extractor** (`server/src/memory/extractor.ts`) — fire-and-forget async call after every mission (completed or failed); reads all artifacts, calls LLM with extraction prompt, parses 3–6 typed memories, stores with `autoGenerated: true` and `missionId` provenance
- **Executor** now calls `retrieveRelevantMemories(query, agentId, 8)` per task instead of loading all memories; query = `${desire} ${task.title} ${task.brief}`
- **Planner** receives `buildPlannerMemoryContext()` in the CEO user prompt — last 5 completed missions + memories with importance ≥ 0.75
- `POST /api/memories/search` endpoint using `searchAllMemories(query, limit)`
- `POST /api/memories` now accepts `tier`, `importance`, `tags`

#### Gateways (Outbound) — to be completed last
| Platform | Status |
|---|---|
| Telegram | ✅ Working (bot token + chat ID) |
| Slack | ✅ Working (bot token + channel) |
| Discord | ✅ Working (bot token + channel ID) |
| SMS (Twilio) | ✅ Working (SID + token + numbers) |
| Home Assistant | ✅ Working (base URL + token) |
| WhatsApp | 🔲 Scaffolded (needs Meta Business API) |
| Email | 🔲 Scaffolded (SMTP not implemented) |
| Google | 🔲 Scaffolded (OAuth pending) |
| Microsoft | 🔲 Scaffolded (OAuth pending) |
| Apple | 🔲 Scaffolded (OAuth pending) |
| WeChat | 🔲 Scaffolded (requires CN account) |
| Webhook | 🔲 Scaffolded (outbound only, no receiver) |

- **Broadcast** — fan-out message to all connected functional gateways on mission completion

#### Local Models (Ollama)
- Status check (running / offline + version)
- Download models from curated catalog with live progress streaming
- Remove installed models
- Installed models appear in all model dropdowns

---

### Frontend (`ui/`)

#### Layout
- **Top navbar** — "THE FOUNDATION" wordmark + Dashboard, Memory, Skills, Gateways (left) + Extras, Settings, Roster (right)
- **Left sidebar** — workflow sections grouped: AI (Chat, Research, Compare, Cookbook), Content (Docs, Email, Notes), Agency (Missions, Graph, Kanban, Sessions)
- Layout: `46px topbar / [72px sidebar | 1fr workspace]` grid; both nav surfaces visible on every page

#### Views — Live

| View | What It Does |
|---|---|
| **Dashboard** | Stat strip (missions, running, completed, spend, agents), live SSE feed, active/recent mission panels |
| **Sessions** | Named workspaces — create, rename, delete, switch; input + button side-by-side |
| **Missions** | Dispatch console, plan approval card, crew strip, 3-column task board, artifact viewer, failure diagnosis, per-task retry button |
| **Kanban** | Full 6-column kanban (Triage → To-Do → Ready → Running → Blocked → Done) across all tasks |
| **Graph** | Interactive pan/zoom agent dependency graph; click any node to inspect task output |
| **Skills** | Browse, filter by category, install/uninstall, upload from file, import from URL, create custom |
| **Memory** | Rebuilt: debounced search bar (280ms), tier filter chips (Episodic/Semantic/Procedural/Preference) with counts + color dots, scope filter, new form fields (tier picker, importance 0–1 slider); `MemoryCard` shows tier badge, auto-generated badge with Sparkles icon, importance bar, tags, and mission provenance footer |
| **Settings** | Providers (API key, base URL, test with model picker, delete, eye reveal, floating Models popup button, AgentRouter `?` info button with spoof toggle), Models (planner + default + division routing + per-agent routing toggle + Apply to All), Pricing table, General (theme, budget cap, handoff delay), Local/Ollama, Tools (Firecrawl card with key management), Auth (multi-user management), **Version Control** (save/restore/trash app snapshots with health audit + nav chip); sticky subtabs |
| **Gateways** | Connect Telegram, Slack, Discord, SMS, Home Assistant; test + send |
| **Roster** | Browse all 217 agents by division, edit persona/name/emoji/vibe, assign per-agent tools, restore to original |

#### Views — Live (all implemented)

| View | What It Does |
|---|---|
| **Chat** | Streaming chat with conversation history (localStorage), model + agent persona picker (grouped by provider), memory injection, system prompt config; **Fusion mode** — query 2+ models in parallel, see per-model results as they arrive, synthesized answer with accent border; user-configurable model selection stored in localStorage |
| **Research** | Dispatch a research mission → live SSE log → rendered markdown report; history sidebar |
| **Compare** | Side-by-side prompt runner across N models in parallel with live streaming, token count, latency, and cost stats |
| **Cookbook** | Ollama model browser with RAM preset filters; download with live SSE progress; remove installed models |
| **Documents** | Markdown editor with preview toggle, AI assist bar (improve/expand/summarize/fix/bullets), word count, localStorage persistence |
| **Email** | Paste-and-analyze email assistant: AI triage labels, one-sentence summary, editable reply draft with improve action |
| **Notes** | Three-tab workspace: freeform notes (sidebar + editor), to-do checklist, mission calendar view |
| **Extras** | Theme picker (dark/light/system), Brave Search API key config, system prompt presets with CRUD, 2FA TOTP setup |

#### UI Features
- **Dark / Light / System** theme (CSS variables, no flash)
- **Fully responsive** — tablet (≤1024px) and mobile (≤768px) layouts; bottom nav on mobile
- **Real-time SSE** — live feed in Dashboard, live task board updates in Missions, streaming output in agent output panel
- **Model picker** — grouped by provider with `<optgroup>`, shows pricing per million tokens
- **Per-agent model routing** — searchable table, individual Save per row, Apply to All button
- **Sticky subtabs** in Settings with proper bottom padding so the border clears the buttons
- **Task retry button** — gold pill on failed/blocked task cards; retries only that task + downstream, not the whole mission
- **Task error display** — error message shown inline when a failed task card is expanded
- **Session form** — proper flex layout (input + Create button side by side)
- **Equal-height skill cards** — flex column layout, description fills space, instructions code pinned to bottom
- **Skill URL import** — inline URL bar with keyboard shortcuts (Enter/Escape)
- **Key management** — saved badge, eye reveal button, delete key button per provider
- **No horizontal scroll** — `overflow-x: hidden` on all scroll containers, corrected grid column definitions
- **Boot animation** — Three.js + GSAP preloader (`Bootup.tsx`) plays on first load across all app entry paths (auth check, lock screen, main shell)
- **Research roster hint** — bottom hint bar in Research agent grid links directly to the Roster overlay
- **Settings Models toggle** — "Division routing" / "Per-agent routing" buttons switch between the two model routing sections; active override counts shown as badges
- **Spend analytics** — CSS bar charts (agent + model breakdown) and daily sparkline on Dashboard, powered by `GET /api/analytics`
- **Multi-user lock screen** — two-step flow: user-picker grid (emoji + name + role badge) → PIN entry; auto-skips picker when only one user exists
- **Auth user management** — Settings → Auth tab: user cards with role badges, "Add user" modal (name/PIN/role/emoji/color), per-user "Change PIN" modal, inline disable-auth; admin-only user deletion
- **Duplicate model key fix** — Email view deduplicates models by ID before rendering `<option>` elements; eliminates React key collision warning
- **Input box-sizing fix** — `.text-in` and `.select` now use `box-sizing: border-box` globally; prevents width overflow in constrained layouts

---

### Shared Types (`packages/shared/`)

All domain types defined once and imported by both server and UI:
`Agent` (+ `tools?: string[]`), `AppVersion`, `Division`, `Session`, `Mission`, `Task`, `Artifact`, `Skill`, `MemoryNote`, `Gateway`, `FounderEvent`, `ModelInfo`, `LocalModel`, `OllamaStatus`, `Settings`, `ProviderPublic`, `ServerInfo`, `PlanResult`, `PendingPlanTask`, `MissionTemplate`, `AuthUser`

---

## What's Left To Do

### Stub Views to Build (in order)

- [x] **Chat** — streaming chat with history, model/agent picker, memory injection
- [x] **Research** — dispatches a full mission, streams live log, renders final report
- [x] **Compare** — N-model parallel prompt runner with token/latency/cost stats
- [x] **Cookbook** — Ollama model browser with RAM presets, download progress, remove
- [x] **Documents** — markdown editor + preview + 5 AI assist actions, localStorage
- [x] **Email** — paste email → AI triage labels + summary + editable reply draft
- [x] **Notes** — three-tab: notes editor, to-do checklist, mission calendar
- [x] **Extras** — theme picker, Brave API key, system prompt presets, 2FA TOTP

### Tools Roadmap

| Tool | Status |
|---|---|
| `web_search` (Brave) | ✅ Live |
| `web_fetch` | ✅ Live |
| `firecrawl_scrape` | ✅ Live — Firecrawl v1 REST API, LLM-ready markdown, 12k char cap |
| `code_exec` | ✅ Live — sandboxed JS VM |
| `sandbox_exec` | ✅ Live — E2B isolated Ubuntu micro-VM (Python, Node, packages, servers) |
| `git_lifecycle` | ✅ Live — clone/branch/test/diff/commit/push/PR via E2B + GitHub token |
| `browser_control` | ✅ Live — allowlisted Chromium nav, click, form, screenshot via Playwright |
| `desktop_control` | ✅ Live (experimental) — E2B Linux GUI with OCR + mouse/keyboard |
| `gateway_send` | ✅ Live — fan-out to Slack/Telegram/Discord/SMS/Home Assistant |
| `read_file` / `write_file` | ✅ Live — mission workspace file ops |
| `http_request` | ✅ Live — arbitrary HTTP to any URL |
| `consult_agent` | ✅ Live — dynamically built per mission; any agent queries a teammate |

All external tool output wrapped in `[EXTERNAL_CONTENT_START/END]` markers and scanned for 13 prompt-injection patterns before reaching the model.

---

### Gateways (saved for last)

- [ ] **Inbound gateways** — receive messages from Telegram/Slack/Discord and trigger a mission automatically
- [ ] **WhatsApp gateway** — needs Meta Business API credentials
- [ ] **Email gateway** — SMTP send + IMAP/webhook receive
- [ ] **OAuth gateways** — Google (Gmail/Calendar), Microsoft (Teams/Outlook), Apple iMessage
- [ ] **Webhook** — outbound only; needs inbound receiver

### Agent & Mission Improvements

- [x] **Agent tool use** — per-agent tool allowlist (`Agent.tools[]`); 12 tools: `web_search`, `web_fetch`, `firecrawl_scrape`, `http_request`, `code_exec`, `sandbox_exec`, `git_lifecycle`, `browser_control`, `desktop_control`, `gateway_send`, `read_file`, `write_file`; sandboxed JS VM, mission-scoped workspace for file ops; toggles in Roster agent editor; global master switch in Settings → Tools
- [x] **Streaming output in UI** — `task.delta` chunks accumulate in `deltas[taskId]`; center-stage renders a live `.live-stream` block with blinking caret during active tasks
- [x] **Agent-to-agent messaging** — `consult_agent` tool dynamically built from the mission crew; any agent can query a teammate mid-task; target agent runs a focused mini-chat and returns a response; emits `task.tool_call` + `task.thinking` events; available automatically when crew has 2+ members
- [x] **Mission templates** — save any completed mission's plan (crew + tasks + strategy) as a reusable template; template list in sidebar; one-click relaunch skips planning and goes straight to `awaiting_approval`; full CRUD via `GET/POST/DELETE /api/templates`
- [x] **Partial approval** — remove or rename individual tasks before approving; removed tasks can be restored; server accepts the edited list
- [x] **Mission abort** — Abort button in mission header while running; stops after the current task finishes; mission marked `aborted`

### Data & Export

- [x] **File attachments** — upload text files from the Console; content injected into mission desire with clear markers so all agents see it
- [x] **Export bundle** — download a mission as markdown (`GET /api/missions/:id/export`) via Export button in mission header
- [x] **Mission search** — live search/filter across past missions by title + desire in the sidebar
- [x] **Spend analytics** — `GET /api/analytics` aggregates spend by agent, model, and day; CSS bar charts + sparkline on Dashboard
- [x] **Artifact versioning** — `version` field on `Artifact` increments on retry; v2+ badge shown on artifact cards

### Settings & Config

- [x] **Skill marketplace** — "Marketplace" subtab in Skills; 12 curated community skills with category filter, star count, and one-click Import; `GET /api/skills/marketplace` + `POST /api/skills/marketplace/import`
- [x] **Division-level model routing** — assign a model to an entire division; toggled via "Division routing" / "Per-agent routing" buttons in Models tab
- [x] **Prompt injection protection** — `sanitizeExternalContent()` wraps all external tool output (`web_search`, `web_fetch`, `http_request`) in `[EXTERNAL_CONTENT_START/END]` markers; 13 regex patterns flag injection attempts with a security warning
- [x] **Multi-user / auth** — full multi-user system: `AuthUser` type (id, name, role, emoji, color); user management routes (`GET/POST/PUT/DELETE /api/auth/users`); lock screen shows user-picker grid → PIN entry; Settings → Auth tab lets admin add/remove users and change PINs; legacy single-PIN data auto-migrates to first admin on startup

### Deep Memory & Knowledge (Planned)

- [ ] **Phase 2 — GraphRAG** — entity extraction from artifacts, lightweight graph storage in JSON store, graph-enhanced context for Engineering/Academic/Product agents; `extractEntities()` → upsert nodes/edges, `buildGraphContext(query)` → inject named entity neighborhood into agent prompts
- [ ] **Mem0 cloud / Zep integration** — optional external memory service instead of local lexical retrieval; local-first approach already working, external service as opt-in upgrade

### Multi-Model & Reasoning

- [ ] **Multi-agent debate** — multiple agents (or model personas) argue a question in structured rounds; moderator summarizes consensus; useful for high-stakes planning decisions
- [ ] **HITL gatekeeper UI** — admin approval queue view in the UI for pending tool-call approvals (server side already implemented, UI surface pending)

### Gateways (Inbound)

- [ ] **Inbound Telegram/Slack/Discord** — receive a message and auto-trigger a mission
- [ ] **WhatsApp, Email, Google, Microsoft, Apple** — adapter stubs exist; need credentials/OAuth

### Polish

- [x] **Notification center** — `notif.ts` pub/sub store; `Notifications.tsx` with `ToastStack` (auto-dismiss 2s), `NotifPanel` (slide-in with filter tabs + clear all), `NotifBell` (unread badge); wired into App.tsx for mission.done/failed, task.done/blocked, plan.ready, artifact.created events
- [x] **Keyboard shortcuts** — `?` toggles shortcuts panel; `Ctrl+K` focuses dispatch; `Ctrl+1–9` jump to sidebar sections; `Esc` closes overlays; `ShortcutsPanel` modal shows full reference; `?` button added to topbar
- [x] **Dark/light theme for code blocks** — `--code-bg` / `--code-fg` / `--code-border` CSS variables always stay dark; applied to artifact pre, skill detail pre, inspect output pre, agent persona pre; inline code styled consistently
- [x] **Agent avatar images** — `avatarUrl?: string` on `Agent` type; Roster edit form has image URL input with live preview; roster card shows `<img>` when set, falls back to emoji; avatar shown in AgentDoc header
- [x] **Onboarding flow** — `OnboardCard` on Dashboard shows 3 guided steps (add API key → launch mission → explore roster); step completion auto-detected; "Go to …" action buttons per step; dismissible (persisted to localStorage); hidden once dismissed

---

## Tech Stack

| Layer | Tech |
|---|---|
| Package manager | pnpm (monorepo workspaces) |
| Runtime | Node.js + tsx |
| API server | Express |
| AI SDKs | Direct fetch (OpenAI-compat wire format), Anthropic Messages API |
| Database | Single JSON file (`data/founder.json`) |
| Frontend | React 18 + Vite |
| Styling | Plain CSS (design system in `styles.css`) |
| Icons | Lucide React |
| Type sharing | `@founder/shared` workspace package |
| Fonts | Fraunces (display), Hanken Grotesk (UI), JetBrains Mono (mono) |
