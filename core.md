# THE FOUNDATION — Core Architecture

> This document describes the full structure of **The Foundation** — an AI agency command deck. Use it to generate an animated globe / 3D visualization for the **Core** page of the application.

---

## What Is The Foundation?

The Foundation is a **real-time AI agency dashboard**. The user (the Founder) types what they want built. The platform assembles a hand-picked crew from **200+ specialist AI agents**, decomposes the work into a dependency-ordered task graph, and executes the tasks sequentially — one agent hands off to the next in a live stream the Founder watches unfold.

The metaphor is a **high-tech creative agency**: the Founder is the client, the CEO (orchestrator) is the Chief of Staff, agents are specialist team members, and missions are client briefs.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + TypeScript |
| Backend | Node.js + Express (TypeScript, run via `tsx watch`) |
| Real-time | Server-Sent Events (SSE) — one persistent stream per active mission |
| Database | Single JSON file (`data/founder.json`) — in-memory with file flush |
| 3D / Visualization | Three.js + WebGL + GSAP |
| Monorepo | pnpm workspaces — `ui/`, `server/`, `packages/shared/` |
| Shared types | `@founder/shared` — TypeScript interfaces shared by both sides |

---

## Navigation Structure

### Top Navbar (utility / configuration)
Left cluster:
- **Dashboard** — live stats overview
- **Memory** — agent knowledge base
- **Skills** — installed agent capabilities
- **Gateways** — external integrations (Telegram, Discord, Slack, SMS, Webhooks…)
- **Core** — this 3D visualization (the page you're building)

Right cluster:
- **Settings** — providers, model routing, budget, user snapshots, and the read-only **About ME** creator/release page
- **Roster** — full 200+ agent directory (modal overlay)

### Settings release surfaces

- **Version Control** is user-owned workspace state: users can save, restore, rename, trash, and permanently delete snapshots.
- **About ME** is application-owned metadata: creator attribution, live GitHub contribution statistics, and the developer changelog.
- These systems are intentionally isolated. Developer releases never mutate a user's workspace snapshots.

### Left Sidebar (workflow / operational)
Organized into 3 groups:

**AGENCY**
- Missions — active mission list + launch console
- Graph — task dependency graph (DAG visualization)
- Kanban — task board (columns: Triage → To-Do → Ready → Running → Blocked → Done)
- Sessions — workspace management (each session is a separate "company")

**CONTENT**
- Docs — document management (stub)
- Email — email integration (stub)
- Notes — notes & calendar (stub)

**AI**
- Chat — direct AI conversation (stub)
- Research — multi-agent deep research with live report (functional)
- Compare — model comparison (stub)
- Cookbook — prompt library (stub)

---

## The Agent System

### Divisions (16 total)
Agents are organized into **16 specialist divisions**, each with a color, icon, and unique role cluster:

| Division | Focus |
|---|---|
| Academic | Research, citations, analysis |
| Design | UI/UX, brand identity, visual design |
| Engineering | Frontend, backend, DevOps, architecture |
| Finance | Financial modeling, forecasting, analysis |
| Game Development | Game design, mechanics, level design |
| GIS | Geospatial analysis, mapping |
| Marketing | Campaigns, content strategy, SEO |
| Paid Media | Ad buying, performance marketing |
| Product | Product management, roadmaps, specs |
| Project Management | Timelines, coordination, status tracking |
| Sales | Lead generation, outreach, CRM |
| Security | Threat modeling, pen testing, STRIDE |
| Spatial Computing | AR/VR, 3D experiences |
| Specialized | Rare cross-domain specialists |
| Support | Customer success, documentation |
| Testing | QA, automated testing, regression |

### Agent Structure
Each agent is a **markdown file** with:
- YAML frontmatter: `name`, `description`, `emoji`, `color`, `vibe`, `tools`
- Body: the agent's full **persona / system prompt** — injected verbatim at runtime

Agents can be **edited by the Founder** (persona changes are persisted per-agent in the database). Edited agents show a dot indicator in the Roster.

---

## Mission Lifecycle

A mission flows through these states:

```
planning → awaiting_approval → running → completed
                                      ↘ failed
                                      ↘ aborted
                                      ↘ blocked (budget cap hit)
```

### Phase 1 — Planning
1. Founder types a desire in the console and clicks **Dispatch Crew**
2. The **CEO (orchestrator)** receives the desire + full agent catalog
3. CEO calls the configured LLM (planner model) and returns:
   - `strategy` — one-paragraph CEO briefing
   - `crew` — 3–7 hand-picked agents with rationale for each hire
   - `tasks` — 4–9 tasks in dependency order (DAG)
4. Mission status → `awaiting_approval`

### Phase 2 — Partial Approval
The Founder sees the **Plan Approval Card**:
- Full crew list with agent names, divisions, and CEO rationale
- All tasks with titles, briefs, and agent assignments
- Can **remove tasks**, **rename tasks**, or **restore removed tasks**
- Clicks **Approve** → mission starts; or **Reject** → mission cancelled

### Phase 3 — Execution
Tasks run in **topological order** (respecting `dependsOn` edges):
1. The CEO emits a hand-off message before each task
2. The assigned agent receives its persona + skill injections + memory context
3. The agent calls the LLM and streams its output token-by-token to the UI
4. Output is saved as an **Artifact** (markdown, code, JSON, or plain text)
5. Task status advances: `triage → todo → ready → running → done`
6. Failed tasks: status = `failed`, error saved, downstream tasks = `blocked`

### Phase 4 — Completion
- All tasks done → mission = `completed`; outbound notifications sent
- Any task failed → mission = `failed`
- Founder clicks Abort → current task finishes cleanly → mission = `aborted`
- Budget cap hit mid-mission → mission = `blocked`; resume possible

### Task Retry
Any `failed` or `blocked` task can be retried individually:
- The failed task resets to `ready`
- All transitively-blocked downstream tasks reset to `todo`
- Execution resumes from the failed task only (not the whole mission)

---

## Data Objects

### Mission
```
id, sessionId, title, desire, status, strategy, crew[], pendingTasks[],
budgetUsd, spentUsd, createdAt, updatedAt, finishedAt, error, modelOverride
```

### Task
```
id, missionId, title, brief, agentId, agentName, emoji, status, dependsOn[],
order, model, tokensIn, tokensOut, costUsd, startedAt, finishedAt, artifactId, error
```

### Artifact
```
id, missionId, taskId, agentName, title, kind (markdown|code|json|text),
language, content, createdAt, version
```

### Session (Workspace)
```
id, name, createdAt
```
Multiple sessions let the Founder run separate "companies" with isolated missions.

---

## Real-Time Event Stream

Every active mission has a **persistent SSE connection** from browser to server (`/api/missions/:id/stream`). Events emitted during execution:

| Event Type | Description |
|---|---|
| `mission.created` | Mission object created |
| `mission.planning` | CEO started planning |
| `mission.crew` | Crew assembled |
| `mission.strategy` | CEO briefing delivered |
| `mission.status` | Status change (running / completed / failed / aborted) |
| `task.created` | Task materialized |
| `task.status` | Task moved to new kanban column |
| `task.thinking` | CEO hand-off message (before agent starts) |
| `task.delta` | Streaming token chunk from agent |
| `task.tool_call` | Agent invoked a tool (web search, web fetch) |
| `task.cost` | Token and cost update |
| `artifact.created` | Agent produced a deliverable |
| `log` | General diagnostic message |

---

## Provider System

The Foundation supports **12 AI providers** — all OpenAI-compatible except Anthropic and Google which have native streaming APIs:

| Provider | Models |
|---|---|
| Anthropic | Claude Opus 4.8, Sonnet 4.6, Haiku 4.5 |
| OpenAI | GPT-4o, GPT-4.1, o4-mini |
| Google | Gemini 2.5 Pro, Gemini 2.5 Flash |
| xAI | Grok 3, Grok 3 Mini |
| Mistral AI | Mistral Large, Mistral Small, Codestral |
| DeepSeek | DeepSeek V3, DeepSeek R1 |
| Groq | Llama 3.3 70B, Llama 3.1 8B (ultra-fast inference) |
| OpenRouter | 200+ models via unified gateway |
| OpenAI-compat | Any custom OpenAI-compatible endpoint |
| AgentRouter | Unified gateway — Claude, GPT, DeepSeek, Zhipu AI |
| Z.AI | GLM-5.2 (1M context), GLM-5 Turbo, GLM-4.7, GLM-4.6V |
| Ollama | Any locally-installed model (free, runs on device) |

Model routing is **per-agent** — each of the 200+ agents can be assigned a different model. The Founder sets a default model, a planner model, and optional per-agent overrides in Settings.

---

## Skills & Memory

### Skills
Instructions injected into **every agent's system prompt** when installed:
- Examples: "Web Research", "Brand Voice", "Accessibility-First", "Secure by Default"
- Founders can create custom skills, upload YAML skill files, or import from a URL

### Memory
Scoped knowledge notes stored per-agent or globally:
- `global` scope — injected into all agents
- Agent-scoped — only that agent sees it
- Use case: persistent facts ("our brand uses Inter font"), client preferences, domain knowledge

---

## Gateways (External Integrations)

Outbound notification adapters — fire when a mission completes or an event occurs:

| Platform | Status |
|---|---|
| Webhooks | Live — POST JSON to any URL |
| Telegram | Live — Bot API |
| Discord | Live — chat.postMessage |
| Slack | Live — chat.postMessage |
| SMS | Live — Twilio |
| Home Assistant | Live — notify.notify |
| WhatsApp | Scaffold (adapter pending) |
| Email | Scaffold (adapter pending) |
| WeChat | Scaffold (adapter pending) |
| Google | Scaffold — OAuth for Gmail/Calendar/Drive |
| Microsoft | Scaffold — Graph API for Teams/Outlook |
| Apple | Scaffold — APNs |

---

## Views Summary (17 Total)

### Fully Functional
| View | Role |
|---|---|
| Missions | Core workspace — launch, watch, approve, retry, abort missions |
| Graph | SVG DAG showing task dependencies for the active mission |
| Kanban | Drag-free kanban of all tasks across all columns |
| Sessions | Create and switch workspaces |
| Dashboard | Stats: total missions, spend, active agents, recent activity |
| Memory | Create / delete / scope memory notes |
| Skills | Install / uninstall / create / upload skills |
| Gateways | Configure external notification channels |
| Settings | Provider keys, model routing, budget, tools, local models |
| Research | Multi-agent deep research — runs 5 specialist agents in parallel, synthesizes a structured report |
| Roster | Modal overlay — full agent directory with search, edit persona, restore defaults |

### Stub (UI shell, feature pending)
| View | Planned purpose |
|---|---|
| Chat | Direct conversation with any single agent |
| Compare | Side-by-side model output comparison |
| Cookbook | Saved prompt library |
| Docs | Document creation and management |
| Email | Email drafting and inbox integration |
| Notes | Notes, tasks, calendar view |
| Core | This 3D architecture visualization |

---

## The Core Visualization — Design Intent

The **Core** page is a real-time 3D visualization of the application's own architecture. It should feel like looking at a **living solar system** where each module orbits the central intelligence.

### Orbital Rings
Four rings represent four layers of the application:

| Ring | Color | Modules | Role |
|---|---|---|---|
| Ring 1 (r=7) | Gold/Orange `#E8924C` | Dashboard, Memory, Skills, Gateways, Settings | Configuration & intelligence layer |
| Ring 2 (r=13) | Blue `#4C9BE8` | Missions, Graph, Kanban, Sessions | Agency operations layer |
| Ring 3 (r=19) | Green `#4CE89B` | Docs, Email, Notes | Content & communication layer |
| Ring 4 (r=25) | Purple `#9B4CE8` | Chat, Research, Compare, Cookbook | AI interaction layer |

### Centre
- **THE FOUNDATION** — large gold `#C9A84C` sphere, continuously pulsing
- Represents the central intelligence: the orchestrator, the CEO, the mission engine
- All connection lines emanate from here

### Relationships to Express
- Centre → Ring 1: Configuration feeds the intelligence (providers, skills, memory)
- Centre → Ring 2: Operations run the missions (the core product loop)
- Centre → Ring 3: Content flows out of missions (deliverables, communications)
- Centre → Ring 4: AI tools extend the Founder's direct capabilities
- All rings orbit at different speeds — the agency is always in motion

### Atmosphere
- **Dark space** background `#08090d`
- **Star particle field** — 3,000+ points
- **Expanding pulse rings** radiating from centre
- **Pulse particles** flowing along connection lines (data in motion)
- **Additive blending** for all glow effects — never harsh, always luminous
- **Auto-rotation** with smooth drag-to-orbit and scroll-to-zoom
- **Click any node** → navigates to that section of the app

---

## Key Numbers (at a glance)

| Metric | Value |
|---|---|
| Total AI agents | 200+ |
| Divisions | 16 |
| Supported providers | 12 |
| Supported gateway platforms | 12 |
| Application views | 17 (11 live, 6 stubs + Core) |
| Mission states | 7 |
| Task states | 7 |
| Event types | 13 |
| Orbital rings in Core view | 4 |
| Nodes in Core visualization | 17 modules + 1 centre = 18 total |
