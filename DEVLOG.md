# The Founder — Development Log

A day-by-day record of building **The Founder** from scratch: an AI agency orchestration platform where a single "desire" spins up a crew of AI agents, decomposes it into a task graph, and executes it live — with streaming output, a budget meter, gateways to the real world, and a command-deck UI worthy of the name.

---

## Stack at a Glance

| Layer | Choice |
|-------|--------|
| Frontend | React 18 + Vite + TypeScript |
| Backend | Node 20 + Express + TypeScript |
| AI | Anthropic SDK (Claude), OpenAI, Gemini, Grok, Mistral, Groq, OpenRouter, Ollama |
| 3D / Animation | Three.js + GSAP |
| Graph | @xyflow/react |
| Charts | Recharts |
| Sandbox | E2B (Ubuntu micro-VM) |
| Browser Automation | Playwright |
| Persistence | Single-file JSON store (`founder.json`) |
| Monorepo | pnpm workspaces (`@founder/ui`, `@founder/server`, `@founder/shared`) |

---

## Build Log

| Date | Focus Area | What Was Done |
|------|------------|---------------|
| **Apr 20** | Project Kickoff | Decided the concept: a "desire" → crew → task DAG (Directed Acyclic Graph) → live execution loop. Initialised pnpm monorepo with `ui`, `server`, and `shared` packages. Wired up Vite for the frontend, Express for the backend. First `pnpm dev` that actually starts both. |

| **Apr 21** | First API Contact | Installed `@anthropic-ai/sdk`. Got a raw Claude API call returning from the server. Wrote the seed data model in a scratchpad — `Session`, `Mission`, `Task`, `Agent`, `Artifact`. Nothing persisted yet but the shape is right. |

| **Apr 23** | Data Layer | Built the in-memory JSON store with synchronous disk writes to `founder.json`. Everything lives in one file for now; can migrate to Postgres later. Defined all types in `@founder/shared`. |

| **Apr 24** | Agent Catalog — v1 | Designed the first 30 agents across 8 divisions. Each agent gets a name, emoji, division tag, markdown persona, and a list of allowed tools. Started thinking about how the planner would pick from this catalog. |

| **Apr 26** | Planning Pipeline | Built the first pass of `planner.ts`. Claude receives the full agent catalog and the user's desire, and returns a strategy, a crew (with rationale per agent), and a task DAG (Directed Acyclic Graph) with dependencies. First successful plan: *"Write a blog post about the future of AI."* |

| **Apr 28** | Execution Engine | `executor.ts` now walks the task DAG (Directed Acyclic Graph) in dependency waves — tasks whose dependencies are complete run next. Upstream artifacts get injected as context. First end-to-end mission finished: planner → executor → artifact saved to DB. Took about 45 seconds. |

| **Apr 29** | SSE Streaming | Replaced the polling approach with Server-Sent Events. The client subscribes to `/api/stream` and receives `task.delta`, `task.thinking`, `task.status`, `artifact.created`, and `mission.status` events in real time. Watching Claude type token-by-token in the terminal was the moment it clicked. |

| **May 1** | React Shell | Built the main `App.tsx`: top navbar, section-based routing, sidebar. First usable Missions view — type a desire, hit launch, watch the task list populate. Nothing pretty yet but it works end to end in the browser. |

| **May 2** | Mission UI | Designed the mission timeline: task cards with status badges, cost counter, live delta stream rendered in a panel. The budget meter ticks up in real time as tokens arrive. Added abort button. |

| **May 4** | Budget & Cost Tracking | Added per-task token cost calculation using provider pricing tables. Settings now has a budget cap. Missions abort cleanly (not crash) when the cap is hit, and the UI shows why. |

| **May 5** | Roster Panel | Built the Roster modal. Browse all 30+ agents by division, click to expand, edit persona markdown, change emoji and colour, toggle tools on/off. Agent overrides saved to DB; restored via `/api/agents/:id/restore`. |

| **May 7** | 3D Core — Prototype | First Three.js scene: a rotating sphere with five concentric rings, each ring a division tier. Pure proof of concept, no agents yet. GSAP handles the ring tilt and rotation at different speeds. Renders in a `<canvas>` inside a new Core view. |

| **May 9** | Agent Catalog — v2 | Expanded to 80 agents across 16 divisions: Intelligence, Operations, Delivery, Finance, Legal, Creative, Engineering, Research, Marketing, Design, Security, Data, Strategy, HR, Product, Support. Wrote proper system prompts for each. |

| **May 10** | Knowledge Graph | Auto-extract entities (person, company, tech, concept, product, methodology) from mission artifacts using Claude. Build `KnowledgeNode` and `KnowledgeEdge` records. Graph context injected into relevant agent prompts on subsequent missions. |

| **May 12** | Kanban View | Seven-column Kanban: Triage → To-Do → Ready → Running → Approval → Blocked → Done. Cards move columns in real time as SSE events arrive. Task detail panel opens on click. |

| **May 14** | Gatekeeper — Approvals | High-impact tool calls now pause execution and emit an `approval.requested` event. The Gatekeeper view shows the pending call with full payload. Approve or reject; rejection rolls back the task. Configurable timeout auto-rejects unanswered requests. |

| **May 15** | Memory System | Agents can read and write `MemoryNote` records: four tiers (episodic, semantic, procedural, preference), global or per-agent scope. Search endpoint. Importance scoring. Memory panel in UI for viewing and editing notes directly. |

| **May 17** | Multi-Provider Routing | Added OpenAI, Gemini, Grok alongside Claude. Separate planner model vs execution model in settings. Per-agent and per-division model overrides. Fallback chain if a provider call fails. |

| **May 19** | Settings View | Full settings page: provider API key management (masked display, test-connection button), planner model picker, default model picker, budget cap, handoff delay, tool enable/disable toggles, peer-review config. |

| **May 21** | Skills System | Skills are markdown files injected into every agent's system prompt at runtime. Built a marketplace with 8 built-in skills: Chain of Thought, APA Citations, Red Team Thinking, Socratic Questioning, Devil's Advocate, First Principles, SWOT Analysis, Rubber Duck Debug. Install/uninstall per skill. |

| **May 22** | Chat View | Simple direct LLM chat: model selector, streaming response, multi-turn history. Nothing fancy — just useful for quick queries without launching a full mission. |

| **May 24** | Dashboard | Analytics view: total missions, total spend, status breakdown (pie), top agents by task count (bar), spend over time (sparkline). Data from `/api/analytics`. First real Recharts integration. |

| **May 26** | Research View | Multi-specialist research runner. 10 research agents each with a unique "lens": Marketing & SEO, Competitor Intel, Pricing & Monetisation, Investment & VC, UX & Conversion, X/Twitter Intel, Reddit Pulse, Academic & Science, Legal & Regulatory, Geopolitical. Select any combination, run in parallel, get a structured report with findings, metrics, risks, and sources. |

| **May 28** | Core 3D — v2 | Agents now orbit inside their division rings as small glowing nodes. Active agents pulse during execution — colour-coded by division. Click a ring to drill into division and see agents listed below the canvas. Raycast-based hover tooltips. |

| **May 30** | Gateways — Telegram | First real gateway: Telegram. Configure bot token + chat ID. `gateway_send` tool calls the Telegram Bot API. Mission completion triggers a broadcast. Tested live — phone lit up. |

| **Jun 1** | Gateways — Slack & Discord | Added Slack (Bot token + channel, `chat.postMessage`) and Discord (bot token + channel ID). Broadcast fan-out: mission completion sends to all connected, functional gateways simultaneously. |

| **Jun 2** | Debate View | Multi-agent structured debate. Pick agents, set the question, configure rounds. Agents take turns making arguments; each sees the prior turn. Final synthesis panel at the end. Useful for stress-testing decisions. |

| **Jun 4** | SwarmCanvas | Node-graph UI built on `@xyflow/react`. Each node is a workspace/swarm configuration. Edges represent handoff order. Drag to connect, double-click to configure. Run button launches all linked missions in sequence. |

| **Jun 5** | Compare View | Send the same prompt to multiple models in parallel (`/api/chat/fusion`). Side-by-side response panels. Optional peer review: models critique each other and a synthesis is generated. Cost and token count displayed per model. |

| **Jun 7** | Authentication | PIN-based auth system. Single-user setup on first run. Multi-user support with admin role. Each user has emoji + colour avatar. Lock screen UI with user selector. Token-based session management. All auth state stored server-side. |

| **Jun 9** | Skills — Community Layer | Skill sharing: upload a skill to the community marketplace. Other users (or same user across devices) can browse, install, star, and comment on shared skills. Import skill from URL. File upload supported. |

| **Jun 10** | Gateways — SMS & Home Assistant | Added Twilio SMS gateway (account SID + token + from/to numbers). Added Home Assistant (`/api/services/notify/notify`). WhatsApp and WeChat configured in UI but waiting on OAuth setup. Webhooks support inbound receive via `/api/gateways/webhook/:token`. |

| **Jun 12** | Graph View | Live collaboration graph using XYFlow. Agents are nodes coloured by division. Edges appear as hand-offs happen during execution — you can watch the crew pass work around in real time. Task status shown on node badge. |

| **Jun 14** | Sessions / Workspaces | Named sessions: create, rename, delete. Mission history isolated per session. Active session stored in localStorage. Switching sessions changes the entire mission list without losing the current one. |

| **Jun 16** | Bootup Sequence | GSAP-powered Foundation boot animation on app startup. "Waiting → Revealed → Sleeping" lifecycle. `Ctrl+Shift+L` triggers sleep mode; any keypress wakes it with the boot reveal. The system feels like it's coming online. |

| **Jun 18** | Ollama / Local Models | Detect locally running Ollama instance. List available models, pull new ones from the registry, delete installed ones. Route specific agents or divisions to local models via the provider override system. Works offline. |

| **Jun 19** | Version Snapshots | Save full application state as a named version snapshot. Restore to any saved state. Soft-delete to trash with restore option. Permanent delete. Unlimited history. Useful before risky experiments. |

| **Jun 21** | Peer Review System | Optional review pass after each task: a reviewer agent from a different division critiques the artifact before it's finalised. Configurable reviewer division priority. Enabled/disabled per mission via settings. |

| **Jun 23** | Notifications System | `ToastStack` for transient in-app notifications. `NotifBell` in the topbar. `NotifPanel` with persistent notification history (saved to localStorage, auto-pruned). Every system event — mission complete, approval requested, budget warning — surfaces here. |

| **Jun 24** | Keyboard Shortcuts | All navigation shortcuts customisable via a shortcuts panel (`Shift+?`). Edit bindings inline with live chord detection and conflict warnings. Stored in localStorage. Default bindings: `Ctrl+K` dispatch, `Ctrl+0-9` sections, `Escape` close. |

| **Jun 25** | E2B Sandbox & Git Tools | Wired up E2B Ubuntu micro-VM. `sandbox_exec` runs Python/Node with packages, file I/O, and network. `git_lifecycle` gives agents a full Git workflow: clone, init, commit, branch, PR, test. `browser_control` runs headless Playwright inside the sandbox. `desktop_control` experimental desktop automation. |

| **Jun 27** | UI Polish | Replaced all native browser `title` tooltips with a single `GlobalTooltip` system: styled dark pill, positioned above the target, 380 ms delay, instant dismiss on click/scroll. Fixed duplicate label on nav buttons (text + tooltip was showing the same string twice). Fixed trash button tooltip on Skills cards. Cleaned up icon-button UX across all views. |

| **Jun 28** | Where We Are Now | Agent catalog at 200+ agents across 16 divisions. All 17 views functional and connected to live data. Real Claude API. Real gateways (Telegram, Slack, Discord, SMS, Home Assistant). Real sandbox execution (E2B). Real browser automation (Playwright). 11 built-in tools. Multi-provider routing. Skills marketplace. Memory system. Knowledge graph. Approval workflows. Authentication. Version snapshots. The Foundation is live. |

---

## Current Feature Map

```
The Founder
├── Orchestration
│   ├── Planner (desire → crew + task DAG (Directed Acyclic Graph))
│   ├── Executor (dependency-wave DAG (Directed Acyclic Graph) walker)
│   ├── Gatekeeper (approval workflows)
│   └── Peer Review (cross-division artifact review)
│
├── Agent System
│   ├── 200+ agents across 16 divisions
│   ├── Persona markdown + tool lists
│   ├── Per-agent model overrides
│   └── Custom agents via Roster
│
├── Tools
│   ├── web_search (Brave)
│   ├── web_fetch
│   ├── firecrawl_scrape
│   ├── code_exec (sandboxed VM)
│   ├── sandbox_exec (E2B Ubuntu)
│   ├── git_lifecycle
│   ├── browser_control (Playwright)
│   ├── desktop_control (experimental)
│   ├── gateway_send
│   ├── read_file / write_file
│   └── http_request
│
├── Gateways
│   ├── Telegram ✓
│   ├── Slack ✓
│   ├── Discord ✓
│   ├── SMS via Twilio ✓
│   ├── Home Assistant ✓
│   ├── WhatsApp (pending OAuth)
│   ├── WeChat (pending OAuth)
│   ├── Email (pending SMTP)
│   └── Webhooks (inbound)
│
├── Providers
│   ├── Anthropic (Claude)
│   ├── OpenAI (GPT)
│   ├── Google Gemini
│   ├── xAI (Grok)
│   ├── Mistral
│   ├── Deepseek
│   ├── Groq
│   ├── OpenRouter
│   ├── Ollama (local)
│   └── OpenAI-compatible (custom endpoint)
│
├── UI Views (17)
│   ├── Missions      — dispatch + live stream + deliverables
│   ├── Core          — 3D agent hierarchy (Three.js + GSAP)
│   ├── Graph         — live collaboration graph (XYFlow)
│   ├── Kanban        — 7-column task board
│   ├── Dashboard     — analytics + KPIs
│   ├── Skills        — marketplace + custom skills
│   ├── Memory        — global + per-agent notes
│   ├── Gateways      — external channel config
│   ├── Chat          — direct LLM interface
│   ├── Research      — 10-specialist research runner
│   ├── Compare       — multi-model parallel comparison
│   ├── Debate        — multi-agent structured debate
│   ├── SwarmCanvas   — multi-mission orchestration graph
│   ├── Sessions      — workspace management
│   ├── Gatekeeper    — approval queue
│   ├── Documents     — document management
│   └── Settings      — providers, models, budget, tools
│
└── Infrastructure
    ├── SSE real-time streaming
    ├── Single-file JSON store (founder.json)
    ├── Knowledge graph (auto-extracted from artifacts)
    ├── PIN-based auth (single + multi-user)
    ├── Version snapshots + trash
    ├── Bootup / sleep lifecycle
    ├── Customisable keyboard shortcuts
    └── Notification system (toast + persistent panel)
```

---

*Built solo. Started April 20, 2026. Every line written with intent.*
