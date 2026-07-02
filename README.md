<div align="center">

# ⬡ THE FOUNDER

### *You describe the outcome. The agency builds it.*

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](./LICENSE.md)
[![Node](https://img.shields.io/badge/Node-20+-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://typescriptlang.org)
[![Claude](https://img.shields.io/badge/Powered%20by-Claude%20AI-D97706?style=flat-square)](https://anthropic.com)
[![pnpm](https://img.shields.io/badge/pnpm-9-F69220?style=flat-square&logo=pnpm&logoColor=white)](https://pnpm.io)

<br/>

> A **command-deck AI agency** where 200+ specialist agents collaborate in real time.  
> Type a desire. Watch a crew assemble, plan, and execute — live.

<br/>

```
"build me a launch-ready landing page for a coffee startup"
              ↓
    Chief of Staff reads the agency roster
              ↓
    Hand-picks a crew · writes a task graph
              ↓
    Agents execute in dependency order, live
              ↓
    Deliverables, budget, full audit trail
```

</div>

---

## What Is This

**The Founder** is a full-stack AI orchestration platform. You sit at the top of a 200+ agent company, describe an outcome in plain English, and a **Chief of Staff** (Claude) decomposes it into a dependency-aware task graph. Each task is routed to the most appropriate specialist agent, who runs with their own persona, tools, and model. Work compounds — downstream agents receive upstream artifacts as context. You watch every token arrive in real time.

Architecture and metaphor are modelled on [paperclip](https://github.com/paperclipai/paperclip) — *"if an agent is an employee, this is the company."*

---

## How It Works

```
                     ┌──────────────────────────────────────────────┐
  founder's desire ─▶│  CHIEF OF STAFF  (orchestrator / planner)    │
  "build me X"       │  Reads the 217-agent catalog and:            │
                     │   1. Writes a strategy                       │
                     │   2. Hand-picks a crew (with rationale)      │
                     │   3. Emits an ordered task graph (DAG)       │
                     └──────────────────┬───────────────────────────┘
                                        │
                     ┌──────────────────▼───────────────────────────┐
                     │  EXECUTOR  — walks the DAG in waves           │
                     │  Each task → the agent's persona becomes the  │
                     │  system prompt. Upstream deliverables feed in │
                     │  as context so work compounds. Budget checked │
                     │  before every task.                          │
                     └──────────────────┬───────────────────────────┘
                                        │  Server-Sent Events
                     ┌──────────────────▼───────────────────────────┐
                     │  DASHBOARD  — live crew · task graph          │
                     │  streaming token feed · deliverables          │
                     │  budget meter · approval queue               │
                     └──────────────────────────────────────────────┘
```

- **217 agents across 16 divisions** — loaded from markdown personas at startup. Each agent is a system prompt with a name, emoji, division, and tool allowlist.
- **Multi-provider, bring-your-own-key** — route the planner and every agent to any model on Anthropic, OpenAI, Gemini, Grok, Mistral, Groq, DeepSeek, OpenRouter, Ollama, or any OpenAI-compatible endpoint. There is no mock mode. Real keys drive real work.
- **Harmony execution** — agents run one hand-off at a time in dependency order. Watch the baton pass across the crew live, visualised in the Graph view.

---

## Views

| View | What It Does |
|------|-------------|
| **Missions** | Dispatch a desire → crew + task graph + live streaming + deliverables + budget meter |
| **Core** | 3D ring-based agency visualisation — divisions orbit as rings, agents glow when active |
| **Graph** | Live collaboration graph — agents as nodes, hand-offs as edges, active agent pulses |
| **Kanban** | Active mission tasks across 7 columns: Triage · To-Do · Ready · Running · Approval · Blocked · Done |
| **Dashboard** | Mission analytics — spend, status breakdown, top agents, cost over time |
| **Research** | 10-specialist research runner — Marketing, Competitor Intel, Investment, UX, Legal, and more |
| **Compare** | Send the same prompt to N models in parallel; synthesise results with peer review |
| **Debate** | Multi-agent structured debate — configurable agents, rounds, and live turn-taking |
| **Skills** | Marketplace of prompt-injection skills; installed skills run inside every agent |
| **Memory** | Durable notes (global or per-agent) injected into agents at run time |
| **Gateways** | Connect Telegram · Slack · Discord · SMS · Home Assistant · Webhooks |
| **Swarm Canvas** | Drag-and-drop multi-workspace orchestration graph with visual DAG execution |
| **Gatekeeper** | Review and approve/reject pending high-impact tool calls before they execute |
| **Sessions** | Named workspaces — isolated mission histories, switch without losing context |
| **Version Control** | Full-app snapshots with restore, soft-delete trash, and nav chip |
| **Chat** | Direct LLM interface with model selection and streaming |
| **Settings** | Providers · keys · planner model · per-agent routing · budget · tool toggles |

---

## Agent Tools

| Tool | What It Does |
|------|-------------|
| `web_search` | Brave Search API — live web results |
| `web_fetch` | Fetch any URL as clean readable text |
| `firecrawl_scrape` | Render JS-heavy pages → clean Markdown |
| `code_exec` | Sandboxed JS execution for data transforms |
| `sandbox_exec` | Full Ubuntu micro-VM (E2B) — Python, Node, packages, file I/O |
| `git_lifecycle` | Clone · commit · branch · PR · test inside the sandbox |
| `browser_control` | Headless Playwright — navigate, click, fill, screenshot |
| `desktop_control` | Linux desktop in E2B — OCR, click, type *(experimental)* |
| `gateway_send` | Deliver output to Telegram, Slack, Discord, SMS, Home Assistant |
| `read_file` / `write_file` | Persistent mission workspace files |
| `http_request` | Call any HTTP endpoint or webhook |

---

## Subsystem Status

| Subsystem | Status |
|-----------|--------|
| Org Chart & Agents | ✅ 217 agents · 16 divisions · roster browser |
| Work & Task System | ✅ dependency-aware task DAG · Kanban board · audit events |
| Multi-model routing | ✅ per-agent / per-task model across 12 providers · BYO keys |
| Budget & Cost Control | ✅ per-task token cost · per-mission hard cap · live meter |
| Skills | ✅ install/browse/share · injected into every agent prompt |
| Memory | ✅ global + per-agent durable notes · injected at run time |
| Gateways | ◐ Telegram · Slack · Discord · SMS · Home Assistant live; WhatsApp / WeChat / Email scaffolded |
| Activity & Events | ✅ immutable event log · SSE stream |
| Governance & Approvals | ✅ HITL tool gates · bounded peer review · Fusion debate |
| Identity / Multi-tenancy | ✅ multi-user PIN lock screen · role-based access (admin / member) |
| Workspaces & Runtime | ◐ E2B micro-VMs · Git · Playwright · GUI control live |
| Version Control | ✅ full-app snapshots · soft-delete trash · restore · nav chip |
| Knowledge Graph | ✅ auto-extracted entities from artifacts · injected into agent context |
| 3D Core View | ✅ Three.js + GSAP · live agent glow during execution |

---

## Tech Stack

<div align="center">

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 · Vite · TypeScript 5.7 |
| Backend | Node 20 · Express · TypeScript 5.7 |
| AI / LLMs | Anthropic SDK · OpenAI · Gemini · Grok · Mistral · Groq · Ollama · OpenRouter |
| 3D & Animation | Three.js · GSAP |
| Graph UI | @xyflow/react |
| Charts | Recharts |
| Sandbox | E2B (Ubuntu micro-VM) |
| Browser Automation | Playwright |
| Persistence | Single-file JSON store (`founder.json`) → swap Postgres in prod |
| Monorepo | pnpm 9 workspaces — `@founder/ui` · `@founder/server` · `@founder/shared` |

</div>

---

## Monorepo Layout

```
the-founder/
├── packages/shared/        # TypeScript domain types — the server ↔ UI contract
├── server/
│   └── src/
│       ├── agents/         # loads markdown personas into the agent registry
│       ├── providers/      # multi-provider chat + pricing catalog
│       ├── orchestrator/   # planner (crew + DAG) · executor · mission lifecycle
│       ├── gateways/       # outbound channel adapters (Telegram, Slack, etc.)
│       ├── db.ts           # JSON-backed repository (swap for Postgres in prod)
│       └── events.ts       # event bus → Server-Sent Events
├── ui/
│   └── src/
│       ├── views/          # 17 application views
│       └── App.tsx         # shell · routing · auth · keyboard shortcuts
└── _vendor_agency-agents/  # cloned agent roster (source of truth for personas)
```

---

## Quick Start

```bash
# 1. Install dependencies
pnpm install
# or: npm install -g pnpm && pnpm install

# 2. Install Playwright browser (for browser_control tool)
pnpm exec playwright install chromium

# 3. Start server + dashboard together
pnpm dev
```

| Service | URL |
|---------|-----|
| Dashboard | `http://localhost:5173` |
| API / Server | `http://localhost:8787` |

Then open **Settings → Providers** and add an API key for Anthropic, OpenAI, Google, or an OpenAI-compatible endpoint. A valid `ANTHROPIC_API_KEY` in `.env` is auto-registered on boot.

Pick your planner and default models in **Settings → Models**, go to **Missions**, type a desire — and watch the crew assemble and build it, one hand-off at a time.

> **On API keys:** the key must be a real provider API key (e.g. `sk-ant-…` from console.anthropic.com). A Claude Code / subscription token will be rejected with `401 invalid x-api-key`. The app degrades gracefully — tasks fail with the provider's error rather than hanging.

---

## Configuration

See `.env.example` for all options. Key variables:

```env
ANTHROPIC_API_KEY=sk-ant-...          # auto-registered on boot
FOUNDER_MODEL=claude-opus-4-8         # default planner model
FOUNDER_MISSION_BUDGET_USD=1.00       # hard spend cap per mission

# GitHub repo shown in Settings → About ME (format: owner/repo)
FOUNDER_GITHUB_REPO=your-account/the-founder
```

> Cost figures use an approximate per-million-token price table in `server/src/providers/catalog.ts` — adjust to your contract.

---

## Design Language

The dashboard is a deliberate **operations command deck**: deep ink background, warm gold signal, phosphor-green live states, editorial *Fraunces* display serif against *JetBrains Mono* data type — with a grain and dotted-grid atmosphere. Three columns: missions list, the stage (crew + task graph), and a live activity rail (streaming tokens, deliverables, budget).

---

## Changelog

### v1.1.0
- **About ME** — creator profile, current release, copyright attribution
- **Live GitHub data** — stars, forks, open issues, contributor activity, profile links
- **Creator changelog** — read-only semantic release history in `server/src/about.ts`
- **Strict version isolation** — developer releases do not affect user workspace snapshots
- **Settings navigation polish** — each tab opens at the top
- **Marketplace comments** — repaired full-height side panel and responsive stacking

### v1.0.0
- **Version Control** — snapshot workspace, restore any version, soft-delete trash, nav chip
- **12-provider support** — xAI · Mistral · DeepSeek · Groq · OpenRouter · NVIDIA · Ollama · AgentRouter · custom endpoints
- **Swarm Canvas** — drag-and-drop multi-agent workflow builder with visual DAG execution
- **Multi-user auth** — PIN lock screen, role-based access, per-user management
- **Fusion mode** — query N models in parallel from Chat; synthesis LLM combines results
- **Notification deduplication** — welcome toast fires once per session; duplicates purged on boot

---

## License

MIT — see [LICENSE.md](./LICENSE.md) for the full text.

> MIT allows free use, modification, and redistribution of this code.  
> The only requirement is that you preserve the copyright notice and this licence in any copies or forks.

---

<div align="center">

<br/>

**Built by [Ram Phoogat](https://github.com/ramphoogat)**

*Started from zero. Every line written with intent.*

<br/>

`MIT © 2026 Ram Phoogat`

</div>
