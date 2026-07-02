import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { gsap } from "gsap";
import type { Runtime } from "../App";

// ─── helpers ──────────────────────────────────────────────────────────────────

function hexRgb(h: string) {
  return {
    r: parseInt(h.slice(1, 3), 16),
    g: parseInt(h.slice(3, 5), 16),
    b: parseInt(h.slice(5, 7), 16),
  };
}

const glowCache: Record<string, THREE.CanvasTexture> = {};
function getGlow(hex: string): THREE.CanvasTexture {
  if (glowCache[hex]) return glowCache[hex];
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const { r, g, b } = hexRgb(hex);
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0,   `rgba(${r},${g},${b},1)`);
  gr.addColorStop(0.2, `rgba(${r},${g},${b},0.4)`);
  gr.addColorStop(0.6, `rgba(${r},${g},${b},0.06)`);
  gr.addColorStop(1,   `rgba(0,0,0,0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  return (glowCache[hex] = new THREE.CanvasTexture(c));
}

// ─── data types ───────────────────────────────────────────────────────────────

interface SubItem { id: string; name: string; desc: string; }

interface ND {
  id: string;
  name: string;
  ri: number;
  ang: number;
  desc: string;
  children: SubItem[];
}

// ─── ring definitions ─────────────────────────────────────────────────────────

const RING_DEFS = [
  { name: "Intelligence Layer", color: "#E8924C", radius: 7,  tiltX:  0.26, tiltZ:  0.14, speed: 0.12,  opacity: 0.28 },
  { name: "Operations Layer",   color: "#4C9BE8", radius: 13, tiltX: -0.35, tiltZ:  0.17, speed: 0.065, opacity: 0.22 },
  { name: "Content Layer",      color: "#4CE89B", radius: 19, tiltX:  0.44, tiltZ: -0.26, speed: 0.038, opacity: 0.18 },
  { name: "AI Layer",           color: "#9B4CE8", radius: 25, tiltX: -0.17, tiltZ:  0.52, speed: 0.022, opacity: 0.15 },
] as const;

// ─── node data (updated + new nodes + children) ───────────────────────────────

const NODES: ND[] = [
  // ── Intelligence Layer (ri: 0) — 5 nodes evenly spaced ─────────────────────
  {
    id: "dashboard", name: "Dashboard", ri: 0, ang: 0,
    desc: "Real-time analytics — spend tracking, mission statistics, agent leaderboard, model cost breakdown, and a live activity feed across all sessions.",
    children: [
      { id: "dash-analytics",   name: "Analytics Overview", desc: "Aggregated mission counts, completion rates, total spend, and task throughput at a glance." },
      { id: "dash-spend",       name: "Spend Tracker",      desc: "Day-by-day USD spend breakdown with per-model and per-agent cost attribution." },
      { id: "dash-leaderboard", name: "Agent Leaderboard",  desc: "Top agents ranked by task count, spend efficiency, and completion rate." },
      { id: "dash-feed",        name: "Activity Feed",      desc: "Live event stream of mission starts, task completions, and agent outputs across all sessions." },
      { id: "dash-models",      name: "Model Breakdown",    desc: "Per-model usage and cost comparison across all configured providers." },
    ],
  },
  {
    id: "memory", name: "Memory", ri: 0, ang: Math.PI * 2 / 5,
    desc: "Persistent knowledge layer — global and per-agent scoped notes injected into every prompt, semantic search, and GraphRAG entity extraction from mission artifacts.",
    children: [
      { id: "mem-global",   name: "Global Notes",     desc: "Company-wide facts, rules, and context injected into every agent prompt regardless of scope." },
      { id: "mem-agent",    name: "Agent-Scoped",     desc: "Per-agent memory notes that persist across missions and are injected into that agent's system prompt." },
      { id: "mem-search",   name: "Memory Search",    desc: "Lexical search across all memory notes with relevance ranking and tag filtering." },
      { id: "mem-graph",    name: "Knowledge Graph",  desc: "Entity-relation graph auto-extracted from mission artifacts. Visualize connections between people, companies, and technologies." },
      { id: "mem-graphrag", name: "GraphRAG",         desc: "1-hop neighborhood context injection — queries the knowledge graph to enrich agent prompts with related entity context." },
      { id: "mem-backend",  name: "Memory Backend",   desc: "Configurable storage: Local lexical retriever, Mem0 cloud API, or Zep self-hosted vector memory." },
    ],
  },
  {
    id: "skills", name: "Skills", ri: 0, ang: Math.PI * 4 / 5,
    desc: "Modular capability injection — installed skills enhance every agent's system prompt with specialized instructions. Install from the marketplace or author custom skills.",
    children: [
      { id: "skill-research", name: "Web Research",      desc: "Structured web research methodology — query formulation, source evaluation, and synthesis protocols." },
      { id: "skill-brand",    name: "Brand Voice",       desc: "Company tone, style guidelines, and messaging rules injected into creative agent prompts." },
      { id: "skill-code",     name: "Code Generator",    desc: "Best-practice coding patterns, documentation standards, and testing guidelines for engineering agents." },
      { id: "skill-data",     name: "Data Analyst",      desc: "Statistical reasoning, chart interpretation, and data storytelling techniques for analyst agents." },
      { id: "skill-a11y",     name: "Accessibility",     desc: "WCAG standards and inclusive design principles injected into UX and content agents." },
      { id: "skill-custom",   name: "Custom Skills",     desc: "Author and upload your own skill files via markdown or import from the community marketplace." },
    ],
  },
  {
    id: "gateways", name: "Gateways", ri: 0, ang: Math.PI * 6 / 5,
    desc: "External notification integrations — route mission outputs and alerts to Telegram, Discord, Slack, SMS via Twilio, custom Webhooks, and Home Assistant in real time.",
    children: [
      { id: "gw-telegram", name: "Telegram Bot",   desc: "Send mission results and alerts to a Telegram bot. Supports formatted messages and file delivery." },
      { id: "gw-discord",  name: "Discord Bot",    desc: "Post agent outputs to Discord channels or DMs via bot token integration." },
      { id: "gw-slack",    name: "Slack App",      desc: "Deliver mission summaries to Slack channels or users via incoming webhooks." },
      { id: "gw-sms",      name: "SMS (Twilio)",   desc: "Send SMS notifications for critical mission events via Twilio's messaging API." },
      { id: "gw-webhook",  name: "Webhook",        desc: "POST mission events and outputs to any custom HTTP endpoint in real time." },
      { id: "gw-ha",       name: "Home Assistant", desc: "Trigger Home Assistant automations and notifications from mission completion events." },
    ],
  },
  {
    id: "settings", name: "Settings", ri: 0, ang: Math.PI * 8 / 5,
    desc: "Global configuration — provider API keys, per-agent model routing, budget caps, HITL approval flows, QA peer review, memory backend selection, and local Ollama model management.",
    children: [
      { id: "set-providers",  name: "Provider Keys",    desc: "Configure API keys for Anthropic, OpenAI, Gemini, Groq, DeepSeek, Mistral, and any OpenAI-compatible provider." },
      { id: "set-routing",    name: "Model Routing",    desc: "Assign specific models to individual agents or let the system auto-route based on task type and cost." },
      { id: "set-budget",     name: "Budget Caps",      desc: "Set per-mission and daily spend limits. Missions auto-abort when thresholds are reached." },
      { id: "set-hitl",       name: "HITL Controls",   desc: "Human-in-the-loop settings — require approval for crew plans, task plans, or high-risk tool calls." },
      { id: "set-qa",         name: "QA Peer Review",  desc: "Enable an independent QA agent to review and score each task output before acceptance." },
      { id: "set-mem-back",   name: "Memory Backend",  desc: "Switch between Local lexical memory, Mem0 cloud API, or Zep self-hosted vector memory." },
      { id: "set-local",      name: "Local Models",    desc: "Manage Ollama-served local models — pull, remove, and route agents to on-device inference." },
      { id: "set-tools",      name: "Tool Config",     desc: "Enable/disable agent tools globally and set API keys for web search, browser, and external services." },
    ],
  },

  // ── Operations Layer (ri: 1) — 5 nodes evenly spaced ───────────────────────
  {
    id: "missions", name: "Missions", ri: 1, ang: 0.26,
    desc: "Core workspace — launch missions, review and approve AI crew and task plans with HITL, watch live SSE execution, retry failed tasks, view artifacts, and export results.",
    children: [
      { id: "mis-launch",    name: "Mission Launcher", desc: "Enter a goal, choose a session, select a model, and optionally apply a template to start a new mission." },
      { id: "mis-crew",      name: "Crew Planner",     desc: "Review the AI-assembled crew of specialist agents before approving. Customize roles and task assignments." },
      { id: "mis-tasks",     name: "Task Graph",       desc: "Dependency-ordered task plan generated from the mission goal. Approve, modify, or reject individual tasks." },
      { id: "mis-live",      name: "Live Execution",   desc: "Real-time SSE stream of agent outputs, tool calls, and task completions as the mission runs." },
      { id: "mis-artifacts", name: "Artifacts",        desc: "All documents, code, reports, and HTML/React/Vue artifacts produced. Preview interactive components inline." },
      { id: "mis-history",   name: "Mission History",  desc: "Browse past missions with full output history, spend summary, and one-click re-run capability." },
    ],
  },
  {
    id: "swarm", name: "Swarm", ri: 1, ang: 0.26 + Math.PI * 2 / 5,
    desc: "Visual Swarm Canvas — build multi-agent pipelines with a drag-and-drop node editor. Connect agents into conditional execution graphs with success/failure branching.",
    children: [
      { id: "swm-workspaces", name: "Workspaces",      desc: "Saved pipeline canvases. Each workspace holds a named node graph that can be run on demand." },
      { id: "swm-nodes",      name: "Agent Nodes",     desc: "Drag specialist agents from the palette onto the canvas. Each node runs its task when activated." },
      { id: "swm-edges",      name: "Cond. Edges",     desc: "Connect nodes with always/success/failure conditional edges to define branching execution paths." },
      { id: "swm-start",      name: "Start Node",      desc: "Pipeline entry point. Holds the initial goal prompt that kicks off the swarm run." },
      { id: "swm-gateways",   name: "Gateway Output",  desc: "Route final outputs to external channels (Telegram, Slack, Discord) at the end of a pipeline." },
      { id: "swm-run",        name: "Live Run",        desc: "Watch nodes light up in real time as the swarm executes. Expand completed nodes to see their outputs." },
    ],
  },
  {
    id: "graph", name: "Graph", ri: 1, ang: 0.26 + Math.PI * 4 / 5,
    desc: "SVG DAG visualization — shows the full task dependency chain for the active mission with live execution state overlaid on each node.",
    children: [
      { id: "graph-dag",     name: "DAG View",        desc: "Directed acyclic graph rendering of all tasks, dependencies, and execution order for the active mission." },
      { id: "graph-deps",    name: "Dependencies",    desc: "Visualize which tasks must complete before others can start. Highlights the critical path." },
      { id: "graph-exec",    name: "Exec. Order",     desc: "Topological sort overlay showing the sequence in which the executor will process tasks." },
      { id: "graph-inspect", name: "Node Inspector",  desc: "Click any task node to inspect its current status, output, assigned agent, and retry history." },
    ],
  },
  {
    id: "kanban", name: "Kanban", ri: 1, ang: 0.26 + Math.PI * 6 / 5,
    desc: "Real-time task board — Triage, To-Do, Ready, Running, Blocked, Done columns with live status streaming across all active missions.",
    children: [
      { id: "kb-triage",  name: "Triage Queue",     desc: "Newly created tasks pending review before entering the active execution queue." },
      { id: "kb-active",  name: "Active Queue",     desc: "Tasks currently assigned and in progress across all running missions." },
      { id: "kb-blocked", name: "Blocked Tasks",    desc: "Tasks awaiting an upstream dependency, HITL approval, or manual resolution." },
      { id: "kb-done",    name: "Done Board",       desc: "Completed tasks with output previews, agent attribution, and spend totals." },
      { id: "kb-stream",  name: "Status Streaming", desc: "Real-time SSE updates move cards between columns automatically as task state changes." },
    ],
  },
  {
    id: "sessions", name: "Sessions", ri: 1, ang: 0.26 + Math.PI * 8 / 5,
    desc: "Workspace isolation — create and switch between separate company or project sessions, each with their own missions, memory, and analytics.",
    children: [
      { id: "ses-manager",   name: "Session Manager", desc: "Create, rename, and delete named sessions. Each maintains isolated mission and memory data." },
      { id: "ses-switch",    name: "Quick Switch",    desc: "Instantly jump between sessions from the nav panel without losing active mission context." },
      { id: "ses-isolation", name: "Data Isolation",  desc: "Each session has its own mission history, memory notes, and analytics. Completely separated." },
      { id: "ses-history",   name: "History",         desc: "Browse all past missions within a session with spend summaries and date filtering." },
    ],
  },

  // ── Content Layer (ri: 2) — 3 nodes ─────────────────────────────────────────
  {
    id: "docs", name: "Docs", ri: 2, ang: 0.7,
    desc: "Document creation and management — rich text and markdown editing for mission deliverables and knowledge base articles with AI-assisted writing and export.",
    children: [
      { id: "docs-editor", name: "Doc Editor",  desc: "Full-featured rich text editor with formatting, headings, lists, and inline media support." },
      { id: "docs-md",     name: "Markdown",    desc: "Write in raw markdown with live preview. Supports code blocks, tables, and frontmatter." },
      { id: "docs-ai",     name: "AI Writing",  desc: "Generate, expand, or refine document sections using the active AI agent as a writing assistant." },
      { id: "docs-export", name: "Export",      desc: "Export documents as PDF, Markdown, or plain text. Link to mission artifacts for one-click delivery." },
    ],
  },
  {
    id: "email", name: "Email", ri: 2, ang: Math.PI * 2 / 3 + 0.7,
    desc: "Email drafting and management — AI-assisted composition with mission context, inbox viewing, and gateway-based delivery routing.",
    children: [
      { id: "email-compose", name: "Composer",   desc: "Draft emails with full formatting and AI assistance. Reference mission artifacts in the body." },
      { id: "email-ai",      name: "AI Draft",   desc: "Generate complete email drafts from a brief — subject, tone, and CTA determined by the assigned agent." },
      { id: "email-inbox",   name: "Inbox",      desc: "Browse received messages, thread replies, and manage email context for ongoing missions." },
      { id: "email-gateway", name: "Delivery",   desc: "Route outgoing emails through configured SMTP gateways for automated delivery." },
    ],
  },
  {
    id: "notes", name: "Notes", ri: 2, ang: Math.PI * 4 / 3 + 0.7,
    desc: "Quick capture and task management — notes, to-do lists, and a calendar view for scheduling and follow-ups tied to sessions.",
    children: [
      { id: "notes-capture", name: "Quick Capture", desc: "One-click note creation with auto-tagging to the current session and date." },
      { id: "notes-todos",   name: "Task List",     desc: "Checkbox-based to-do lists with priority flags and due date assignment." },
      { id: "notes-cal",     name: "Calendar",      desc: "Visual calendar showing scheduled notes, tasks, and mission milestones by day and week." },
      { id: "notes-tags",    name: "Session Tags",  desc: "Tag notes to sessions, agents, or missions for cross-reference and filtering." },
    ],
  },

  // ── AI Layer (ri: 3) — 5 nodes evenly spaced ────────────────────────────────
  {
    id: "chat", name: "Chat", ri: 3, ang: 0.96,
    desc: "Direct agent conversation — persistent threads with any AI agent, full memory and skill injection, tool access, and artifact output including live HTML/React/Vue components.",
    children: [
      { id: "chat-agent",     name: "Agent Selector",    desc: "Choose any agent from any division to start a direct conversation thread." },
      { id: "chat-thread",    name: "Persistent Thread", desc: "Conversation history persists across page reloads and sessions for ongoing workflows." },
      { id: "chat-memory",    name: "Memory Context",    desc: "Relevant memory notes are automatically retrieved and injected at the start of each reply." },
      { id: "chat-tools",     name: "Tool Access",       desc: "Agents in chat can use all configured tools — web search, code execution, browser, and more." },
      { id: "chat-artifacts", name: "Custom Artifacts",  desc: "Agents output live HTML, React, and Vue artifacts rendered as interactive sandboxed iframes." },
    ],
  },
  {
    id: "research", name: "Research", ri: 3, ang: 0.96 + Math.PI * 2 / 5,
    desc: "Deep multi-agent research — 5 specialist agents run in parallel to decompose queries, gather sources, and synthesize findings into a structured live report.",
    children: [
      { id: "res-decompose", name: "Query Decomposer", desc: "Breaks the research question into 5 focused sub-queries assigned to specialist agents." },
      { id: "res-parallel",  name: "Parallel Agents",  desc: "5 research agents execute concurrently, each investigating one angle of the topic." },
      { id: "res-sources",   name: "Source Gatherer",  desc: "Each agent fetches, reads, and evaluates web sources for credibility and relevance." },
      { id: "res-synthesis", name: "Live Synthesis",   desc: "A master agent synthesizes all findings into a structured report with citations as outputs stream in." },
      { id: "res-export",    name: "Report Export",    desc: "Export the full research report as a document, with all agent findings and source citations." },
    ],
  },
  {
    id: "compare", name: "Compare", ri: 3, ang: 0.96 + Math.PI * 4 / 5,
    desc: "Side-by-side model comparison — test the same prompt across multiple AI providers simultaneously to benchmark performance, quality, and cost per task type.",
    children: [
      { id: "cmp-select", name: "Model Selector",  desc: "Choose up to 4 models across different providers to compare in a single run." },
      { id: "cmp-side",   name: "Side-by-Side",    desc: "Outputs appear in parallel columns with synchronized streaming for direct comparison." },
      { id: "cmp-prompt", name: "Prompt Tester",   desc: "Enter any prompt once and run it across all selected models simultaneously." },
      { id: "cmp-cost",   name: "Cost Analysis",   desc: "See token counts and estimated USD cost for each model's response in real time." },
    ],
  },
  {
    id: "cookbook", name: "Cookbook", ri: 3, ang: 0.96 + Math.PI * 6 / 5,
    desc: "Prompt library and mission templates — save, organize, and reuse effective prompts and proven workflow templates across missions and sessions.",
    children: [
      { id: "cook-library",   name: "Prompt Library",    desc: "Browse and search saved prompts with full-text search and category filtering." },
      { id: "cook-templates", name: "Mission Templates", desc: "Save any completed mission's crew and task structure as a reusable template." },
      { id: "cook-tags",      name: "Tag Organizer",     desc: "Categorize prompts by agent type, use case, or project for rapid discovery." },
      { id: "cook-share",     name: "Prompt Sharing",    desc: "Export prompts as JSON or share with team members within the same session." },
    ],
  },
  {
    id: "debate", name: "Debate", ri: 3, ang: 0.96 + Math.PI * 8 / 5,
    desc: "AI Debate Arena — run structured multi-round debates between multiple agents or models, each arguing different positions to surface divergent perspectives.",
    children: [
      { id: "deb-setup",     name: "Debate Setup",    desc: "Define the question, select 2-4 participant agents or models, and set the number of rounds." },
      { id: "deb-rounds",    name: "Round System",    desc: "Each round, all participants respond in sequence, referencing and challenging prior arguments." },
      { id: "deb-stream",    name: "Live Streaming",  desc: "Watch each agent's argument stream in real time with per-participant colored panels." },
      { id: "deb-synthesis", name: "Synthesis",       desc: "A moderator agent summarizes areas of agreement and key points of contention after all rounds." },
    ],
  },
];

const CENTRE = {
  id: "foundation",
  name: "THE FOUNDATION",
  color: "#C9A84C",
  desc: "The central intelligence — orchestrator, CEO, and mission engine. Assembles specialist AI crews from 200+ agents across 16 divisions, decomposes goals into dependency-ordered task graphs, and executes them via real-time SSE streams with HITL approval, QA peer review, GraphRAG memory injection, and live artifact generation.",
};

// ─── panel sub-components ─────────────────────────────────────────────────────

const MUTED = "#706a60";
const TAG_BASE: React.CSSProperties = {
  padding: "4px 10px",
  border: "1px solid rgba(255,255,255,0.05)",
  borderRadius: 7, fontSize: "0.68rem",
  cursor: "pointer", background: "rgba(255,255,255,0.01)",
  display: "inline-flex", alignItems: "center", gap: 5,
  color: "#e8e4dc", transition: "all 0.2s", fontFamily: "inherit",
};

function Dot({ color }: { color: string }) {
  return <span style={{ width: 5, height: 5, borderRadius: "50%", background: color, display: "inline-block", flexShrink: 0 }} />;
}

function PanelLabel({ text }: { text: string }) {
  return <div style={{ fontSize: "0.62rem", textTransform: "uppercase", letterSpacing: "0.08em", color: MUTED, marginBottom: 8 }}>{text}</div>;
}

function TagRow({ children }: { children: React.ReactNode }) {
  return <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 16 }}>{children}</div>;
}

function TagBtn({ color, label, onClick }: { color: string; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={TAG_BASE}
      onMouseEnter={e => {
        (e.currentTarget as HTMLButtonElement).style.borderColor = color;
        (e.currentTarget as HTMLButtonElement).style.background = `${color}10`;
        (e.currentTarget as HTMLButtonElement).style.color = color;
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.05)";
        (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.01)";
        (e.currentTarget as HTMLButtonElement).style.color = "#e8e4dc";
      }}
    >
      <Dot color={color} />{label}
    </button>
  );
}

function Divider() {
  return <div style={{ height: 1, background: "rgba(255,255,255,0.04)", margin: "4px 0 14px" }} />;
}

function NodePanel({
  nd, onSelect, onDrillIn,
}: {
  nd: ND;
  onSelect: (id: string) => void;
  onDrillIn: (nd: ND, child?: SubItem) => void;
}) {
  const rc = RING_DEFS[nd.ri];
  const sameRing = NODES.filter(n => n.ri === nd.ri && n.id !== nd.id);
  return (
    <>
      <div style={{
        display: "inline-flex", alignItems: "center", gap: 5,
        padding: "3px 10px", borderRadius: 10,
        fontSize: "0.62rem", fontWeight: 600,
        textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 12,
        background: `${rc.color}12`, color: rc.color, border: `1px solid ${rc.color}30`,
      }}>
        <Dot color={rc.color} />{rc.name}
      </div>
      <div style={{ fontSize: "1.3rem", fontWeight: 800, lineHeight: 1.15, marginBottom: 6, color: rc.color }}>
        {nd.name}
      </div>
      <div style={{ fontSize: "0.78rem", color: MUTED, lineHeight: 1.65, marginBottom: 18 }}>{nd.desc}</div>

      <PanelLabel text="Connected To" />
      <TagRow>
        <TagBtn color={CENTRE.color} label="THE FOUNDATION" onClick={() => onSelect("foundation")} />
      </TagRow>

      {sameRing.length > 0 && (
        <>
          <PanelLabel text="Same Layer" />
          <TagRow>
            {sameRing.map(sn => (
              <TagBtn key={sn.id} color={rc.color} label={sn.name} onClick={() => onSelect(sn.id)} />
            ))}
          </TagRow>
        </>
      )}

      {nd.children.length > 0 && (
        <>
          <Divider />
          <PanelLabel text={`Inside ${nd.name}`} />
          <TagRow>
            {nd.children.map(child => (
              <TagBtn key={child.id} color={rc.color} label={child.name} onClick={() => onDrillIn(nd, child)} />
            ))}
          </TagRow>
          <button
            onClick={() => onDrillIn(nd)}
            style={{
              width: "100%", padding: "7px 12px", marginTop: 2,
              background: `${rc.color}10`, border: `1px solid ${rc.color}28`,
              borderRadius: 8, color: rc.color, cursor: "pointer",
              fontSize: "0.68rem", fontFamily: "inherit", fontWeight: 600,
              transition: "all 0.2s", display: "flex", alignItems: "center",
              justifyContent: "center", gap: 6,
            }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = `${rc.color}20`; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = `${rc.color}10`; }}
          >
            ↓ Explore {nd.name} in 3D
          </button>
        </>
      )}
    </>
  );
}

function DrillPanel({
  parentNd, childNd, onBack, onSelectChild,
}: {
  parentNd: ND;
  childNd: SubItem | null;
  onBack: () => void;
  onSelectChild: (c: SubItem | null) => void;
}) {
  const rc = RING_DEFS[parentNd.ri];
  return (
    <>
      {/* breadcrumb */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
        <button
          onClick={onBack}
          style={{
            background: "none", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 6,
            color: MUTED, cursor: "pointer", padding: "2px 8px", fontSize: "0.62rem",
            fontFamily: "inherit", transition: "all 0.2s",
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = CENTRE.color; (e.currentTarget as HTMLButtonElement).style.color = CENTRE.color; }}
          onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.06)"; (e.currentTarget as HTMLButtonElement).style.color = MUTED; }}
        >← Back</button>
        <span style={{ fontSize: "0.6rem", color: "rgba(255,255,255,0.2)" }}>Foundation</span>
        <span style={{ fontSize: "0.6rem", color: "rgba(255,255,255,0.15)" }}>›</span>
        <button
          onClick={() => onSelectChild(null)}
          style={{
            background: "none", border: "none", cursor: "pointer",
            color: childNd ? MUTED : rc.color, fontSize: "0.6rem", fontFamily: "inherit",
            padding: 0, transition: "color 0.2s",
          }}
        >{parentNd.name}</button>
        {childNd && (
          <>
            <span style={{ fontSize: "0.6rem", color: "rgba(255,255,255,0.15)" }}>›</span>
            <span style={{ fontSize: "0.6rem", color: rc.color }}>{childNd.name}</span>
          </>
        )}
      </div>

      {childNd ? (
        <>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", borderRadius: 10,
            fontSize: "0.62rem", fontWeight: 600, textTransform: "uppercase" as const, letterSpacing: "0.06em",
            marginBottom: 12, background: `${rc.color}12`, color: rc.color, border: `1px solid ${rc.color}30`,
          }}>
            <Dot color={rc.color} />{parentNd.name}
          </div>
          <div style={{ fontSize: "1.1rem", fontWeight: 800, lineHeight: 1.2, marginBottom: 6, color: rc.color }}>
            {childNd.name}
          </div>
          <div style={{ fontSize: "0.78rem", color: MUTED, lineHeight: 1.65, marginBottom: 16 }}>{childNd.desc}</div>
          <Divider />
          <PanelLabel text="Other Components" />
          <TagRow>
            {parentNd.children.filter(c => c.id !== childNd.id).map(c => (
              <TagBtn key={c.id} color={rc.color} label={c.name} onClick={() => onSelectChild(c)} />
            ))}
          </TagRow>
        </>
      ) : (
        <>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", borderRadius: 10,
            fontSize: "0.62rem", fontWeight: 600, textTransform: "uppercase" as const, letterSpacing: "0.06em",
            marginBottom: 12, background: `${rc.color}12`, color: rc.color, border: `1px solid ${rc.color}30`,
          }}>
            <Dot color={rc.color} />{rc.name}
          </div>
          <div style={{ fontSize: "1.3rem", fontWeight: 800, lineHeight: 1.15, marginBottom: 6, color: rc.color }}>
            {parentNd.name}
          </div>
          <div style={{ fontSize: "0.78rem", color: MUTED, lineHeight: 1.65, marginBottom: 16 }}>{parentNd.desc}</div>
          <PanelLabel text="Components — click to inspect" />
          <TagRow>
            {parentNd.children.map(c => (
              <TagBtn key={c.id} color={rc.color} label={c.name} onClick={() => onSelectChild(c)} />
            ))}
          </TagRow>
        </>
      )}
    </>
  );
}

function CentrePanel({ onSelect }: { onSelect: (id: string) => void }) {
  return (
    <>
      <div style={{
        display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", borderRadius: 10,
        fontSize: "0.62rem", fontWeight: 600, textTransform: "uppercase" as const, letterSpacing: "0.06em",
        marginBottom: 12, background: "rgba(201,168,76,0.08)", color: CENTRE.color,
        border: "1px solid rgba(201,168,76,0.2)",
      }}>
        <Dot color={CENTRE.color} />Central Intelligence
      </div>
      <div style={{ fontSize: "1.3rem", fontWeight: 800, lineHeight: 1.15, marginBottom: 6, color: CENTRE.color }}>
        {CENTRE.name}
      </div>
      <div style={{ fontSize: "0.78rem", color: MUTED, lineHeight: 1.65, marginBottom: 18 }}>{CENTRE.desc}</div>
      {RING_DEFS.map((rc, ri) => {
        const rn = NODES.filter(n => n.ri === ri);
        return (
          <div key={ri}>
            <PanelLabel text={rc.name} />
            <TagRow>
              {rn.map(nd => (
                <TagBtn key={nd.id} color={rc.color} label={nd.name} onClick={() => onSelect(nd.id)} />
              ))}
            </TagRow>
          </div>
        );
      })}
    </>
  );
}

// ─── main component ───────────────────────────────────────────────────────────

type PanelData =
  | { kind: "centre" }
  | { kind: "node"; nd: ND }
  | { kind: "drill"; parentNd: ND; childNd: SubItem | null }
  | null;

export function CoreView({ rt: _rt }: { rt: Runtime }) {
  const mountRef  = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lblcRef   = useRef<HTMLDivElement>(null);
  const ttpRef    = useRef<HTMLDivElement>(null);

  const [panel,        setPanel]        = useState<PanelData>(null);
  const [activeFilter, setActiveFilter] = useState("all");
  const [hovering,     setHovering]     = useState(false);
  const [isDrilled,    setIsDrilled]    = useState(false);

  // callable refs bridging React ↔ Three.js
  const applyFilterFn   = useRef<(f: string) => void>(() => {});
  const selectFn        = useRef<(id: string) => void>(() => {});
  const deselectFn      = useRef<() => void>(() => {});
  const resetViewFn     = useRef<() => void>(() => {});
  const drillInFn       = useRef<(nd: ND, child?: SubItem) => void>(() => {});
  const drillOutFn      = useRef<() => void>(() => {});
  const setDrillChildFn = useRef<(c: SubItem | null) => void>(() => {});

  useEffect(() => {
    if (!mountRef.current || !canvasRef.current || !lblcRef.current || !ttpRef.current) return;
    const mount  = mountRef.current!;
    const canvas = canvasRef.current!;
    const lblc   = lblcRef.current!;
    const ttp    = ttpRef.current!;

    // ── renderer — reuse the persistent canvas element so React StrictMode's
    //   double-invocation never creates two WebGL contexts simultaneously ──────
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x08090d, 1);

    // ── scene / camera ────────────────────────────────────────────────────────
    const scene  = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, mount.clientWidth / mount.clientHeight, 0.1, 300);
    camera.position.set(0, 10, 22);

    const ctrl = new OrbitControls(camera, renderer.domElement);
    ctrl.enableDamping    = true;
    ctrl.dampingFactor    = 0.05;
    ctrl.minDistance      = 12;
    ctrl.maxDistance      = 75;
    ctrl.enablePan        = false;
    ctrl.autoRotate       = true;
    ctrl.autoRotateSpeed  = 0.3;

    const DEFAULT_CAM = new THREE.Vector3(0, 12, 38);

    // ── lights ────────────────────────────────────────────────────────────────
    scene.add(new THREE.AmbientLight(0x44443a, 0.6));
    const pl1 = new THREE.PointLight(0xC9A84C, 0.5, 60);
    pl1.position.set(15, 10, 15);
    scene.add(pl1);
    const pl2 = new THREE.PointLight(0x4C9BE8, 0.2, 50);
    pl2.position.set(-12, -8, -10);
    scene.add(pl2);

    // ── background stars ──────────────────────────────────────────────────────
    {
      const n = 3000;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const r  = 50 + Math.random() * 100;
        const th = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        pos[i * 3]     = r * Math.sin(phi) * Math.cos(th);
        pos[i * 3 + 1] = r * Math.cos(phi);
        pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(th);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const stars = new THREE.Points(geo, new THREE.PointsMaterial({
        color: 0xffffff, size: 0.08, transparent: true, opacity: 0.4, sizeAttenuation: true,
      }));
      stars.userData.isStars = true;
      scene.add(stars);
    }

    // ── nebula blobs ──────────────────────────────────────────────────────────
    const nebulaSprites: THREE.Sprite[] = [];
    ([
      { pos: [40, 15, -30] as [number, number, number],  scale: 45, color: "#3d2a0a" },
      { pos: [-35, -20, 40] as [number, number, number], scale: 55, color: "#1a1a3d" },
      { pos: [20, -30, -50] as [number, number, number], scale: 35, color: "#0a2a1a" },
      { pos: [-50, 25, 20] as [number, number, number],  scale: 40, color: "#2a0a2a" },
    ]).forEach(({ pos, scale, color }) => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 128;
      const x = cv.getContext("2d")!;
      const { r, g, b } = hexRgb(color);
      const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0,   `rgba(${r},${g},${b},0.18)`);
      gr.addColorStop(0.5, `rgba(${r},${g},${b},0.04)`);
      gr.addColorStop(1,   `rgba(0,0,0,0)`);
      x.fillStyle = gr;
      x.fillRect(0, 0, 128, 128);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(cv), transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35,
      }));
      sp.position.set(...pos);
      sp.scale.set(scale, scale, 1);
      sp.userData.isNebula = true;
      scene.add(sp);
      nebulaSprites.push(sp);
    });

    // ── sonar pulse rings ─────────────────────────────────────────────────────
    const verticalPulseRings: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const pr = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.015, 6, 96),
        new THREE.MeshBasicMaterial({
          color: 0xC9A84C, transparent: true, opacity: 0,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      scene.add(pr);
      verticalPulseRings.push(pr);
    }

    // ── centre sphere ─────────────────────────────────────────────────────────
    const centreGroup = new THREE.Group();
    scene.add(centreGroup);

    const centreMat = new THREE.MeshStandardMaterial({
      color: 0xC9A84C, emissive: 0xC9A84C, emissiveIntensity: 0.6,
      metalness: 0.4, roughness: 0.3,
    });
    const centreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 2), centreMat);
    centreMesh.userData.nodeId = "foundation";
    centreGroup.add(centreMesh);

    const wireMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.45, 1),
      new THREE.MeshBasicMaterial({
        color: 0xC9A84C, wireframe: true, transparent: true, opacity: 0.15,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    centreGroup.add(wireMesh);

    const centreGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlow("#C9A84C"), transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    centreGlow.scale.set(5, 5, 1);
    centreGroup.add(centreGlow);

    function setCentreColor(hex: string, duration = 0.45) {
      const color = new THREE.Color(hex);
      const wireMaterial = wireMesh.material as THREE.MeshBasicMaterial;
      const glowMaterial = centreGlow.material as THREE.SpriteMaterial;
      gsap.to(centreMat.color, { r: color.r, g: color.g, b: color.b, duration, ease: "power2.out" });
      gsap.to(centreMat.emissive, { r: color.r, g: color.g, b: color.b, duration, ease: "power2.out" });
      gsap.to(wireMaterial.color, { r: color.r, g: color.g, b: color.b, duration, ease: "power2.out" });
      glowMaterial.map = getGlow(hex);
      glowMaterial.needsUpdate = true;
    }

    // entrance: start at scale 0
    centreMesh.scale.set(0, 0, 0);
    wireMesh.scale.set(0, 0, 0);
    centreGlow.material.opacity = 0;

    // ── orbital rings + nodes ─────────────────────────────────────────────────
    const ringGroups:      THREE.Group[]  = [];
    const nodeMeshes:      THREE.Mesh[]   = [];
    const nodeGlows:       THREE.Sprite[] = [];
    const nodeImpactGlows: THREE.Sprite[] = [];
    const nodeMap = new Map<THREE.Mesh, ND>();
    const ringVisible = [true, true, true, true];
    let selectedMesh: THREE.Mesh | "centre" | null = null;
    let hoveredMesh:  THREE.Mesh | "centre" | null = null;

    RING_DEFS.forEach((rc, ri) => {
      const rg = new THREE.Group();
      rg.rotation.x = rc.tiltX;
      rg.rotation.z = rc.tiltZ;
      scene.add(rg);
      ringGroups.push(rg);

      // orbital tube
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 180; i++) {
        const a = (i / 180) * Math.PI * 2;
        pts.push(new THREE.Vector3(rc.radius * Math.cos(a), 0, rc.radius * Math.sin(a)));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 180, 0.028, 5, true),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(rc.color), transparent: true, opacity: rc.opacity,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      tube.userData.ringIdx = ri;
      rg.add(tube);

      // nodes
      NODES.filter(n => n.ri === ri).forEach(nd => {
        const col = new THREE.Color(rc.color);
        const px  = rc.radius * Math.cos(nd.ang);
        const pz  = rc.radius * Math.sin(nd.ang);

        const mesh = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.28, 1),
          new THREE.MeshStandardMaterial({
            color: col, emissive: col, emissiveIntensity: 0.5,
            metalness: 0.3, roughness: 0.4, transparent: true, opacity: 1,
          }),
        );
        mesh.position.set(px, 0, pz);
        mesh.userData.nodeId = nd.id;
        rg.add(mesh);
        nodeMeshes.push(mesh);
        nodeMap.set(mesh, nd);

        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getGlow(rc.color), transparent: true, opacity: 0.45,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        glow.position.set(px, 0, pz);
        glow.scale.set(1.6, 1.6, 1);
        rg.add(glow);
        nodeGlows.push(glow);

        const impactGlow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getGlow(rc.color), transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        impactGlow.position.set(px, 0, pz);
        impactGlow.scale.set(2.4, 2.4, 1);
        rg.add(impactGlow);
        nodeImpactGlows.push(impactGlow);

        // floating label
        const lbl = document.createElement("div");
        lbl.textContent = nd.name;
        lbl.dataset.nid = nd.id;
        Object.assign(lbl.style, {
          position: "absolute", fontSize: "0.55rem",
          color: "rgba(232,228,220,0.45)", fontFamily: "'JetBrains Mono', monospace",
          pointerEvents: "none", whiteSpace: "nowrap",
          transform: "translate(-50%, -100%)", paddingBottom: "8px",
          textShadow: "0 1px 6px rgba(0,0,0,0.9)", transition: "opacity 0.2s",
        });
        lblc.appendChild(lbl);

        mesh.scale.set(0, 0, 0);
        glow.material.opacity = 0;
      });
    });

    // ── connection lines ──────────────────────────────────────────────────────
    const CONN_RES = 24;
    const connLines:  THREE.Line[]  = [];
    const connCurves: (THREE.QuadraticBezierCurve3 | null)[] = [];

    NODES.forEach(nd => {
      const rc  = RING_DEFS[nd.ri];
      const pos = new Float32Array((CONN_RES + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
        color: new THREE.Color(rc.color), transparent: true, opacity: 0.06,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      line.userData.ringIdx = nd.ri;
      scene.add(line);
      connLines.push(line);
      connCurves.push(null);
    });

    const tmpWP = new THREE.Vector3();
    function updateConnection(i: number) {
      const mesh = nodeMeshes[i];
      mesh.getWorldPosition(tmpWP);
      const start = new THREE.Vector3(0, 0, 0);
      const dir   = new THREE.Vector3().subVectors(tmpWP, start).normalize();
      const up    = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const perp  = new THREE.Vector3().crossVectors(dir, up).normalize();
      const dist  = start.distanceTo(tmpWP);
      const mid   = new THREE.Vector3().addVectors(start, tmpWP).multiplyScalar(0.5)
        .add(perp.multiplyScalar(dist * 0.08));
      const curve = new THREE.QuadraticBezierCurve3(start, mid, tmpWP.clone());
      connCurves[i] = curve;
      const pts = curve.getPoints(CONN_RES);
      const arr = connLines[i].geometry.attributes.position.array as Float32Array;
      pts.forEach((p, j) => { arr[j * 3] = p.x; arr[j * 3 + 1] = p.y; arr[j * 3 + 2] = p.z; });
      connLines[i].geometry.attributes.position.needsUpdate = true;
    }

    // ── pulse dots ────────────────────────────────────────────────────────────
    const pulseDots = NODES.map((nd) => {
      const rc  = RING_DEFS[nd.ri];
      const dot = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.05, 1),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(rc.color), transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending,
        }),
      );
      scene.add(dot);
      const dotGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlow(rc.color), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      dotGlow.scale.set(0.4, 0.4, 1);
      dot.add(dotGlow);
      return { dot, dotGlow, phase: Math.random() * Math.PI * 2, speed: 0.25 + Math.random() * 0.15, ri: nd.ri };
    });

    // ── drill state ───────────────────────────────────────────────────────────
    let drillActive    = false;
    let drillExiting   = false;
    let drillGroup:     THREE.Group | null = null;
    let drillChildMeshes: THREE.Mesh[]  = [];
    let drillChildGlows:  THREE.Sprite[] = [];
    const drillChildMap = new Map<THREE.Mesh, SubItem>();
    let drillHeroMesh:  THREE.Mesh | null = null;
    let drillHeroGlow:  THREE.Sprite | null = null;
    let currentDrillNd: ND | null  = null;
    let drillHoveredMesh: THREE.Mesh | null = null;

    // ── interaction helpers ───────────────────────────────────────────────────

    function resetVisuals() {
      nodeMeshes.forEach((m, i) => {
        const v = ringVisible[NODES[i].ri];
        gsap.to((m.material as THREE.MeshStandardMaterial), { opacity: v ? 1 : 0.08, duration: 0.3 });
        gsap.to(nodeGlows[i].material, { opacity: v ? 0.45 : 0.03, duration: 0.3 });
      });
      connLines.forEach((cl, i) => {
        const v = ringVisible[NODES[i].ri];
        gsap.to((cl.material as THREE.LineBasicMaterial), { opacity: v ? 0.06 : 0.005, duration: 0.3 });
      });
      ringGroups.forEach((rg, ri) => {
        rg.children.forEach(c => {
          if (c.userData.ringIdx !== undefined) {
            gsap.to(((c as THREE.Mesh).material as THREE.Material & { opacity: number }), {
              opacity: ringVisible[ri] ? RING_DEFS[ri].opacity : 0.02, duration: 0.3,
            });
          }
        });
      });
    }

    function highlightNode(m: THREE.Mesh) {
      const nd = nodeMap.get(m); if (!nd) return;
      const i  = nodeMeshes.indexOf(m);
      gsap.to(m.scale, { x: 1.8, y: 1.8, z: 1.8, duration: 0.25, ease: "back.out(2.5)" });
      gsap.to(nodeGlows[i].scale, { x: 2.8, y: 2.8, duration: 0.25 });
      gsap.to(nodeGlows[i].material, { opacity: 1, duration: 0.2 });
      gsap.to(m.material as THREE.MeshStandardMaterial, { emissiveIntensity: 1.5, duration: 0.2 });
      gsap.to(connLines[i].material as THREE.LineBasicMaterial, { opacity: 0.35, duration: 0.2 });
      ringGroups[nd.ri].children.forEach(c => {
        if (c.userData.ringIdx !== undefined)
          gsap.to(((c as THREE.Mesh).material as THREE.Material & { opacity: number }), { opacity: RING_DEFS[nd.ri].opacity * 2.5, duration: 0.2 });
      });
      nodeMeshes.forEach((nm, j) => {
        if (nm !== m) {
          gsap.to((nm.material as THREE.MeshStandardMaterial), { opacity: 0.2, duration: 0.2 });
          gsap.to(nodeGlows[j].material, { opacity: 0.08, duration: 0.2 });
        }
      });
      connLines.forEach((cl, j) => {
        if (j !== i) gsap.to((cl.material as THREE.LineBasicMaterial), { opacity: 0.02, duration: 0.2 });
      });
    }

    function unhighlightNode(m: THREE.Mesh) {
      if (m === selectedMesh) return;
      const i = nodeMeshes.indexOf(m);
      gsap.to(m.scale,  { x: 1, y: 1, z: 1, duration: 0.3, ease: "power2.out" });
      gsap.to(nodeGlows[i].scale, { x: 1.6, y: 1.6, duration: 0.3 });
      gsap.to(nodeGlows[i].material, { opacity: 0.45, duration: 0.3 });
      gsap.to(m.material as THREE.MeshStandardMaterial, { emissiveIntensity: 0.5, duration: 0.3 });
      resetVisuals();
    }

    function highlightCentre() {
      gsap.to(centreMesh.scale, { x: 1.25, y: 1.25, z: 1.25, duration: 0.25, ease: "back.out(2)" });
      gsap.to(centreGlow.scale, { x: 6.5, y: 6.5, duration: 0.25 });
      gsap.to(centreGlow.material, { opacity: 0.8, duration: 0.2 });
      gsap.to(centreMat, { emissiveIntensity: 1, duration: 0.2 });
      gsap.to((wireMesh.material as THREE.MeshBasicMaterial), { opacity: 0.35, duration: 0.2 });
      connLines.forEach(cl => gsap.to((cl.material as THREE.LineBasicMaterial), { opacity: 0.2, duration: 0.2 }));
      nodeMeshes.forEach((m, i) => {
        gsap.to((m.material as THREE.MeshStandardMaterial), { opacity: 0.3, duration: 0.2 });
        gsap.to(nodeGlows[i].material, { opacity: 0.15, duration: 0.2 });
      });
    }

    function unhighlightCentre() {
      if (selectedMesh === "centre") return;
      gsap.to(centreMesh.scale, { x: 1, y: 1, z: 1, duration: 0.3 });
      gsap.to(centreGlow.scale, { x: 5, y: 5, duration: 0.3 });
      gsap.to(centreGlow.material, { opacity: 0.5, duration: 0.3 });
      gsap.to(centreMat, { emissiveIntensity: 0.6, duration: 0.3 });
      gsap.to((wireMesh.material as THREE.MeshBasicMaterial), { opacity: 0.15, duration: 0.3 });
      resetVisuals();
    }

    // ── drill child hover ─────────────────────────────────────────────────────

    function highlightDrillChild(m: THREE.Mesh) {
      const ci = drillChildMeshes.indexOf(m);
      if (ci < 0) return;
      gsap.to(m.scale, { x: 1.8, y: 1.8, z: 1.8, duration: 0.25, ease: "back.out(2.5)" });
      if (drillChildGlows[ci]) gsap.to(drillChildGlows[ci].material, { opacity: 1.0, duration: 0.2 });
      gsap.to(m.material as THREE.MeshStandardMaterial, { emissiveIntensity: 1.5, duration: 0.2 });
    }

    function unhighlightDrillChild(m: THREE.Mesh) {
      const ci = drillChildMeshes.indexOf(m);
      if (ci < 0) return;
      gsap.to(m.scale, { x: 1, y: 1, z: 1, duration: 0.3, ease: "power2.out" });
      if (drillChildGlows[ci]) gsap.to(drillChildGlows[ci].material, { opacity: 0.5, duration: 0.3 });
      gsap.to(m.material as THREE.MeshStandardMaterial, { emissiveIntensity: 0.5, duration: 0.3 });
    }

    // ── deselect / select ─────────────────────────────────────────────────────

    function doDeselect() {
      if (selectedMesh === "centre") unhighlightCentre();
      else if (selectedMesh) unhighlightNode(selectedMesh);
      selectedMesh = null;
      ctrl.autoRotate = true;
      setPanel(null);
    }

    function doSelect(id: string) {
      if (selectedMesh === "centre") unhighlightCentre();
      else if (selectedMesh) unhighlightNode(selectedMesh);

      if (id === "foundation") {
        selectedMesh = "centre";
        highlightCentre();
        setPanel({ kind: "centre" });
      } else {
        const m = nodeMeshes.find(mm => mm.userData.nodeId === id);
        if (!m) return;
        const nd = nodeMap.get(m)!;
        selectedMesh = m;
        highlightNode(m);
        setPanel({ kind: "node", nd });
      }
      ctrl.autoRotate = false;
    }

    // ── drill in / out ────────────────────────────────────────────────────────

    function doDrillIn(nd: ND, child?: SubItem) {
      if (drillActive || drillExiting) return;
      drillActive = true;
      currentDrillNd = nd;

      // clear any selection
      if (selectedMesh === "centre") unhighlightCentre();
      else if (selectedMesh) unhighlightNode(selectedMesh as THREE.Mesh);
      selectedMesh = null;

      const rc    = RING_DEFS[nd.ri];
      const color = new THREE.Color(rc.color);
      setCentreColor(rc.color);

      // fade out the original mesh for this node
      const origIdx  = nodeMeshes.findIndex(m => m.userData.nodeId === nd.id);
      const starWorld = new THREE.Vector3();
      if (origIdx >= 0) {
        nodeMeshes[origIdx].getWorldPosition(starWorld);
        gsap.to((nodeMeshes[origIdx].material as THREE.MeshStandardMaterial), { opacity: 0, duration: 0.22 });
        gsap.to(nodeGlows[origIdx].material, { opacity: 0, duration: 0.22 });
      }

      // fade out everything else
      gsap.to(centreMat, { emissiveIntensity: 0.05, duration: 0.5 });
      gsap.to((wireMesh.material as THREE.MeshBasicMaterial), { opacity: 0.02, duration: 0.5 });
      gsap.to(centreGlow.material, { opacity: 0.06, duration: 0.5 });
      ringGroups.forEach(rg => {
        rg.children.forEach(c => {
          const mat = (c as THREE.Mesh).material as THREE.Material & { opacity?: number };
          if (mat && mat.opacity !== undefined) gsap.to(mat, { opacity: 0, duration: 0.4 });
        });
      });
      nodeMeshes.forEach((m, i) => {
        if (i !== origIdx) {
          gsap.to((m.material as THREE.MeshStandardMaterial), { opacity: 0, duration: 0.4 });
          gsap.to(nodeGlows[i].material, { opacity: 0, duration: 0.4 });
        }
      });
      nodeImpactGlows.forEach(glow => gsap.to(glow.material, { opacity: 0, duration: 0.25 }));
      pulseDots.forEach(pd => {
        gsap.to(pd.dot.material as THREE.MeshBasicMaterial, { opacity: 0, duration: 0.25 });
        gsap.to(pd.dotGlow.material, { opacity: 0, duration: 0.25 });
      });
      connLines.forEach(cl => gsap.to((cl.material as THREE.LineBasicMaterial), { opacity: 0, duration: 0.4 }));
      lblc.querySelectorAll<HTMLElement>("[data-nid]").forEach(lbl => { lbl.style.opacity = "0"; });

      // Fly directly to the clicked star's live orbital position.
      ctrl.autoRotate = false;
      ctrl.enableDamping = false;
      ctrl.minDistance = 6;
      ctrl.maxDistance = 20;
      const cameraDirection = camera.position.clone().sub(ctrl.target).normalize();
      const focusedCamera = starWorld.clone().add(cameraDirection.multiplyScalar(15));
      const focusTarget = { x: ctrl.target.x, y: ctrl.target.y, z: ctrl.target.z };
      const zoomInTimeline = gsap.timeline({
        onComplete: () => { ctrl.enableDamping = true; },
      });
      zoomInTimeline.to(camera.position, {
        x: focusedCamera.x, y: focusedCamera.y, z: focusedCamera.z,
        duration: 1.0, ease: "power2.inOut",
      }, 0);
      zoomInTimeline.to(focusTarget, {
        x: starWorld.x, y: starWorld.y, z: starWorld.z,
        duration: 1.0, ease: "power2.inOut",
        onUpdate: () => ctrl.target.set(focusTarget.x, focusTarget.y, focusTarget.z),
      }, 0);

      // Build the drill system at the clicked star, not at the Foundation origin.
      drillGroup = new THREE.Group();
      drillGroup.position.copy(starWorld);
      scene.add(drillGroup);
      drillChildMeshes = [];
      drillChildGlows  = [];
      drillChildMap.clear();

      // hero sphere (the node enlarged at centre)
      const heroMat = new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: 0.8, metalness: 0.4, roughness: 0.3,
        transparent: true, opacity: 1,
      });
      drillHeroMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), heroMat);
      drillHeroMesh.scale.set(1, 1, 1);
      drillGroup.add(drillHeroMesh);

      drillHeroGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlow(rc.color), transparent: true, opacity: 0.45,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      drillHeroGlow.scale.set(1.6, 1.6, 1);
      drillGroup.add(drillHeroGlow);

      gsap.delayedCall(0.52, () => {
        if (drillActive) centreGroup.visible = false;
      });
      gsap.to(drillHeroMesh.scale, { x: 3.5, y: 3.5, z: 3.5, duration: 0.72, delay: 0.2, ease: "power2.inOut" });
      gsap.to(drillHeroGlow.scale, { x: 6, y: 6, duration: 0.72, delay: 0.2, ease: "power2.inOut" });
      gsap.to(drillHeroGlow.material, { opacity: 0.7, duration: 0.6, delay: 0.2 });

      // hero label
      const heroLbl = document.createElement("div");
      heroLbl.textContent = nd.name;
      heroLbl.dataset.drillHeroId = "hero";
      Object.assign(heroLbl.style, {
        position: "absolute", fontSize: "0.75rem", fontWeight: "700",
        color: rc.color, fontFamily: "'JetBrains Mono', monospace",
        pointerEvents: "none", whiteSpace: "nowrap",
        transform: "translate(-50%, calc(-100% - 24px))",
        textShadow: "0 1px 8px rgba(0,0,0,0.95)",
        opacity: "0", transition: "opacity 0.4s", letterSpacing: "0.08em",
        textTransform: "uppercase",
      });
      lblc.appendChild(heroLbl);
      setTimeout(() => { heroLbl.style.opacity = "1"; }, 850);

      // child spheres
      const children   = nd.children;
      const childRadius = 4.8;
      children.forEach((childItem, ci) => {
        const ang = (ci / children.length) * Math.PI * 2;
        const px  = childRadius * Math.cos(ang);
        const pz  = childRadius * Math.sin(ang);

        const childMat = new THREE.MeshStandardMaterial({
          color, emissive: color, emissiveIntensity: 0.5, metalness: 0.3, roughness: 0.4,
          transparent: true, opacity: 0,
        });
        const childMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), childMat);
        childMesh.position.set(px, 0, pz);
        childMesh.userData.childId   = childItem.id;
        childMesh.userData.drillChild = true;
        drillGroup!.add(childMesh);
        drillChildMeshes.push(childMesh);
        drillChildMap.set(childMesh, childItem);

        const childGlow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getGlow(rc.color), transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        childGlow.position.set(px, 0, pz);
        childGlow.scale.set(1.5, 1.5, 1);
        drillGroup!.add(childGlow);
        drillChildGlows.push(childGlow);

        // spoke line from hero to child
        const spokeGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0), new THREE.Vector3(px, 0, pz),
        ]);
        const spokeMat = new THREE.LineBasicMaterial({
          color, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false,
        });
        drillGroup!.add(new THREE.Line(spokeGeo, spokeMat));

        const delay = 1.0 + ci * 0.07;
        gsap.to(childMat,         { opacity: 1,   duration: 0.5, delay });
        gsap.to(childGlow.material, { opacity: 0.5, duration: 0.5, delay });
        gsap.to(spokeMat,         { opacity: 0.18, duration: 0.5, delay });

        // child label
        const lbl = document.createElement("div");
        lbl.textContent = childItem.name;
        lbl.dataset.drillNid = childItem.id;
        Object.assign(lbl.style, {
          position: "absolute", fontSize: "0.52rem",
          color: "rgba(232,228,220,0.55)", fontFamily: "'JetBrains Mono', monospace",
          pointerEvents: "none", whiteSpace: "nowrap",
          transform: "translate(-50%, -100%)", paddingBottom: "7px",
          textShadow: "0 1px 6px rgba(0,0,0,0.9)", opacity: "0",
          transition: "opacity 0.3s",
        });
        lblc.appendChild(lbl);
        setTimeout(() => { lbl.style.opacity = "1"; }, (delay + 0.3) * 1000);
      });

      setIsDrilled(true);
      setPanel({ kind: "drill", parentNd: nd, childNd: child ?? null });
    }

    function doDrillOut() {
      if (!drillActive) return;
      const exitingNd = currentDrillNd;
      const returnWorld = new THREE.Vector3();
      if (exitingNd) {
        const original = nodeMeshes.find(m => m.userData.nodeId === exitingNd.id);
        original?.getWorldPosition(returnWorld);
      }
      drillActive   = false;
      drillExiting  = true;
      currentDrillNd = null;

      // Component data clears first; the hero stays visible for the camera pull-back.
      lblc.querySelectorAll("[data-drill-nid]").forEach(el => el.remove());
      const heroLabel = lblc.querySelector("[data-drill-hero-id]") as HTMLElement | null;
      if (heroLabel) {
        heroLabel.style.opacity = "0";
        setTimeout(() => heroLabel.remove(), 900);
      }

      // Fade the child structure while preserving the selected hero star until zoom-out ends.
      if (drillGroup) {
        const dg = drillGroup;
        gsap.to(dg.position, {
          x: returnWorld.x, y: returnWorld.y, z: returnWorld.z,
          duration: 1.0, ease: "power3.inOut",
        });
        dg.traverse(c => {
          if (c === drillHeroMesh || c === drillHeroGlow) return;
          const mat = (c as THREE.Mesh).material as THREE.Material & { opacity?: number };
          if (mat && mat.opacity !== undefined) gsap.to(mat, { opacity: 0, duration: 0.28 });
        });
        if (drillHeroMesh) {
          gsap.to(drillHeroMesh.scale, { x: 1.1, y: 1.1, z: 1.1, duration: 0.95, ease: "power2.inOut" });
          gsap.to(drillHeroMesh.material as THREE.MeshStandardMaterial, { opacity: 0, duration: 0.22, delay: 0.82 });
        }
        if (drillHeroGlow) gsap.to(drillHeroGlow.material, { opacity: 0, duration: 0.25, delay: 0.78 });
        setTimeout(() => scene.remove(dg), 1100);
        drillGroup      = null;
        drillHeroMesh   = null;
        drillHeroGlow   = null;
        drillChildMeshes = [];
        drillChildGlows  = [];
        drillChildMap.clear();
        if (drillHoveredMesh) { drillHoveredMesh = null; }
      }

      // restore camera
      ctrl.minDistance = 12;
      ctrl.maxDistance = 75;
      ctrl.autoRotate  = false;
      const focusTarget = { x: ctrl.target.x, y: ctrl.target.y, z: ctrl.target.z };
      gsap.to(focusTarget, {
        x: 0, y: 0, z: 0,
        duration: 1.0, ease: "power3.inOut",
        onUpdate: () => ctrl.target.set(focusTarget.x, focusTarget.y, focusTarget.z),
      });
      gsap.to(camera.position, {
        x: DEFAULT_CAM.x, y: DEFAULT_CAM.y, z: DEFAULT_CAM.z,
        duration: 1.0, ease: "power3.inOut",
        onComplete: () => {
          drillExiting = false;
          centreGroup.visible = true;
          ctrl.autoRotate = true;
        },
      });

      // Restore the surface behind the hero during the second half of the pull-back.
      setCentreColor(CENTRE.color, 0.6);
      gsap.to(centreMat, { emissiveIntensity: 0.6, duration: 0.5, delay: 0.42 });
      gsap.to((wireMesh.material as THREE.MeshBasicMaterial), { opacity: 0.15, duration: 0.5, delay: 0.42 });
      gsap.to(centreGlow.material, { opacity: 0.5, duration: 0.5, delay: 0.42 });
      nodeMeshes.forEach((m, i) => {
        const v = ringVisible[NODES[i].ri];
        gsap.to((m.material as THREE.MeshStandardMaterial), { opacity: v ? 1 : 0.08, duration: 0.45, delay: 0.48 });
        gsap.to(nodeGlows[i].material, { opacity: v ? 0.45 : 0.03, duration: 0.45, delay: 0.48 });
      });
      connLines.forEach((cl, i) => {
        const v = ringVisible[NODES[i].ri];
        gsap.to((cl.material as THREE.LineBasicMaterial), { opacity: v ? 0.06 : 0.005, duration: 0.45, delay: 0.5 });
      });
      ringGroups.forEach((rg, ri) => {
        rg.children.forEach(c => {
          if (c.userData.ringIdx !== undefined)
            gsap.to(((c as THREE.Mesh).material as THREE.Material & { opacity: number }), {
              opacity: ringVisible[ri] ? RING_DEFS[ri].opacity : 0.02, duration: 0.45, delay: 0.45,
            });
        });
      });

      setIsDrilled(false);
      setPanel(null);
    }

    // expose to React
    drillInFn.current       = doDrillIn;
    drillOutFn.current      = doDrillOut;
    setDrillChildFn.current = (c: SubItem | null) => {
      setPanel(prev => prev?.kind === "drill" ? { ...prev, childNd: c } : prev);
    };
    selectFn.current   = doSelect;
    deselectFn.current = doDeselect;
    resetViewFn.current = () => {
      if (drillActive) {
        doDrillOut();
        return;
      }
      gsap.to(camera.position, { x: DEFAULT_CAM.x, y: DEFAULT_CAM.y, z: DEFAULT_CAM.z, duration: 1.2, ease: "power3.inOut" });
      ctrl.target.set(0, 0, 0);
      doDeselect();
    };

    applyFilterFn.current = (f: string) => {
      if (f === "all") ringVisible.fill(true);
      else { ringVisible.fill(false); ringVisible[+f] = true; }

      nodeMeshes.forEach((m, i) => {
        const v = ringVisible[NODES[i].ri];
        gsap.to(m.scale, { x: v ? 1 : 0.15, y: v ? 1 : 0.15, z: v ? 1 : 0.15, duration: 0.4, ease: "power2.out" });
        gsap.to(nodeGlows[i].material, { opacity: v ? 0.45 : 0.02, duration: 0.4 });
        gsap.to((m.material as THREE.MeshStandardMaterial), { opacity: v ? 1 : 0.06, duration: 0.4 });
        const lbl = lblc.querySelector(`[data-nid="${NODES[i].id}"]`) as HTMLElement | null;
        if (lbl) lbl.style.opacity = v ? "" : "0.03";
      });
      connLines.forEach((cl, i) => {
        gsap.to((cl.material as THREE.LineBasicMaterial), { opacity: ringVisible[NODES[i].ri] ? 0.06 : 0.003, duration: 0.4 });
      });
      ringGroups.forEach((rg, ri) => {
        rg.children.forEach(c => {
          if (c.userData.ringIdx !== undefined)
            gsap.to(((c as THREE.Mesh).material as THREE.Material & { opacity: number }), {
              opacity: ringVisible[ri] ? RING_DEFS[ri].opacity : 0.01, duration: 0.4,
            });
        });
      });
      if (selectedMesh && selectedMesh !== "centre") {
        const snd = nodeMap.get(selectedMesh as THREE.Mesh);
        if (snd && !ringVisible[snd.ri]) doDeselect();
      }
    };

    // ── raycaster + tooltip ───────────────────────────────────────────────────
    const ray   = new THREE.Raycaster();
    const mouse = new THREE.Vector2(-99, -99);
    const downP = { x: 0, y: 0 };

    function showTooltip(name: string, layer: string, color: string, px: number, py: number) {
      const nameEl  = ttp.querySelector(".core-ttp-name") as HTMLDivElement | null;
      const layerEl = ttp.querySelector(".core-ttp-sub")  as HTMLDivElement | null;
      if (nameEl)  { nameEl.textContent = name;  nameEl.style.color = color; }
      if (layerEl) { layerEl.textContent = layer; }
      ttp.style.left      = `${px + 14}px`;
      ttp.style.top       = `${py - 6}px`;
      ttp.style.opacity   = "1";
      ttp.style.transform = "translateY(0)";
    }

    function hideTooltip() {
      ttp.style.opacity   = "0";
      ttp.style.transform = "translateY(4px)";
    }

    function clientToNDC(clientX: number, clientY: number) {
      const rect = mount.getBoundingClientRect();
      return new THREE.Vector2(
        ((clientX - rect.left) / rect.width)  *  2 - 1,
        ((clientY - rect.top)  / rect.height) * -2 + 1,
      );
    }

    const onPointerMove = (e: PointerEvent) => {
      const ndc = clientToNDC(e.clientX, e.clientY);
      mouse.copy(ndc);
      ray.setFromCamera(ndc, camera);

      if (drillActive || drillExiting) {
        const hits = ray.intersectObjects(drillChildMeshes, false);
        if (hits.length) {
          renderer.domElement.style.cursor = "pointer";
          setHovering(true);
          const hit = hits[0].object as THREE.Mesh;
          if (drillHoveredMesh && drillHoveredMesh !== hit) unhighlightDrillChild(drillHoveredMesh);
          drillHoveredMesh = hit;
          const child = drillChildMap.get(hit);
          if (child) showTooltip(child.name, currentDrillNd?.name ?? "", RING_DEFS[currentDrillNd?.ri ?? 0].color, e.clientX, e.clientY);
        } else {
          renderer.domElement.style.cursor = "grab";
          setHovering(false);
          if (drillHoveredMesh) { unhighlightDrillChild(drillHoveredMesh); drillHoveredMesh = null; }
          hideTooltip();
        }
        return;
      }

      const hits = ray.intersectObjects([centreMesh, ...nodeMeshes]);
      if (hits.length) {
        renderer.domElement.style.cursor = "pointer";
        setHovering(true);
        const hit = hits[0].object as THREE.Mesh;
        if (hit === centreMesh) {
          if (hoveredMesh && hoveredMesh !== "centre") unhighlightNode(hoveredMesh as THREE.Mesh);
          hoveredMesh = "centre";
          if (hoveredMesh !== selectedMesh) highlightCentre();
          showTooltip(CENTRE.name, "Central Intelligence", CENTRE.color, e.clientX, e.clientY);
        } else {
          const nd = nodeMap.get(hit);
          if (!nd) return;
          if (hoveredMesh && hoveredMesh !== hit) {
            if (hoveredMesh === "centre") unhighlightCentre();
            else unhighlightNode(hoveredMesh as THREE.Mesh);
          }
          hoveredMesh = hit;
          if (hoveredMesh !== selectedMesh) highlightNode(hit);
          showTooltip(nd.name, RING_DEFS[nd.ri].name, RING_DEFS[nd.ri].color, e.clientX, e.clientY);
        }
      } else {
        renderer.domElement.style.cursor = "grab";
        setHovering(false);
        if (hoveredMesh) {
          if (hoveredMesh === "centre") unhighlightCentre();
          else unhighlightNode(hoveredMesh as THREE.Mesh);
          hoveredMesh = null;
        }
        hideTooltip();
      }
    };

    const onPointerDown = (e: PointerEvent) => { downP.x = e.clientX; downP.y = e.clientY; };
    const onPointerUp   = (e: PointerEvent) => {
      if (drillExiting) return;
      if (Math.hypot(e.clientX - downP.x, e.clientY - downP.y) < 6) {
        const ndc = clientToNDC(e.clientX, e.clientY);
        ray.setFromCamera(ndc, camera);

        if (drillActive) {
          const hits = ray.intersectObjects(drillChildMeshes, false);
          if (hits.length) {
            const child = drillChildMap.get(hits[0].object as THREE.Mesh);
            if (child) setDrillChildFn.current(child);
          }
          return;
        }

        const hits = ray.intersectObjects([centreMesh, ...nodeMeshes]);
        if (hits.length) {
          const hit = hits[0].object as THREE.Mesh;
          if (hit === centreMesh) {
            doSelect("foundation");
          } else {
            const nd = nodeMap.get(hit);
            if (nd) doDrillIn(nd);
          }
        } else doDeselect();
      }
    };

    renderer.domElement.addEventListener("pointermove",  onPointerMove);
    renderer.domElement.addEventListener("pointerdown",  onPointerDown);
    renderer.domElement.addEventListener("pointerup",    onPointerUp);

    // ── label projection ──────────────────────────────────────────────────────
    const halfW = () => mount.clientWidth  / 2;
    const halfH = () => mount.clientHeight / 2;
    const projV = new THREE.Vector3();

    function updateLabels() {
      const w = halfW(), h = halfH();

      if (drillActive) {
        lblc.querySelectorAll<HTMLElement>("[data-nid]").forEach(lbl => { lbl.style.opacity = "0"; });
        // project hero label
        const heroLbl = lblc.querySelector("[data-drill-hero-id]") as HTMLElement | null;
        if (heroLbl && drillHeroMesh) {
          drillHeroMesh.getWorldPosition(projV);
          const p = projV.clone().project(camera);
          if (p.z <= 1) {
            heroLbl.style.left = `${p.x * w + w}px`;
            heroLbl.style.top  = `${-p.y * h + h}px`;
          }
        }
        // project child labels
        drillChildMeshes.forEach(cm => {
          const lbl = lblc.querySelector(`[data-drill-nid="${cm.userData.childId}"]`) as HTMLElement | null;
          if (!lbl) return;
          cm.getWorldPosition(projV);
          const p = projV.clone().project(camera);
          if (p.z > 1) { lbl.style.display = "none"; return; }
          lbl.style.display = "";
          lbl.style.left = `${p.x * w + w}px`;
          lbl.style.top  = `${-p.y * h + h}px`;
        });
        return;
      }

      // normal node labels
      lblc.querySelectorAll<HTMLElement>("[data-nid]").forEach(lbl => {
        const id = lbl.dataset.nid!;
        const i  = NODES.findIndex(n => n.id === id);
        if (i < 0) return;
        const m = nodeMeshes[i];
        m.getWorldPosition(projV);
        const p  = projV.clone().project(camera);
        if (p.z > 1) { lbl.style.opacity = "0"; return; }
        const sx   = p.x * w + w;
        const sy   = -p.y * h + h;
        const dist = projV.distanceTo(camera.position);
        const fade = Math.max(0.1, Math.min(0.55, 1 - dist * 0.008));
        lbl.style.opacity = String(ringVisible[NODES[i].ri] ? fade : 0.03);
        lbl.style.left    = `${sx}px`;
        lbl.style.top     = `${sy - 12}px`;
      });
    }

    // ── entrance ──────────────────────────────────────────────────────────────
    gsap.to(camera.position, { x: DEFAULT_CAM.x, y: DEFAULT_CAM.y, z: DEFAULT_CAM.z, duration: 2.8, ease: "power3.out", delay: 0.4 });
    gsap.to(centreMesh.scale, { x: 1, y: 1, z: 1, duration: 0.7, ease: "back.out(2)", delay: 0.8 });
    gsap.to(wireMesh.scale,   { x: 1, y: 1, z: 1, duration: 0.8, ease: "back.out(1.5)", delay: 0.9 });
    gsap.to(centreGlow.material, { opacity: 0.5, duration: 0.8, delay: 1 });
    NODES.forEach((nd, i) => {
      const delay = 1.1 + nd.ri * 0.25 + i * 0.04;
      gsap.to(nodeMeshes[i].scale, { x: 1, y: 1, z: 1, duration: 0.5, ease: "back.out(2)", delay });
      gsap.to(nodeGlows[i].material, { opacity: 0.45, duration: 0.5, delay });
    });
    connLines.forEach((_, i) => gsap.to((connLines[i].material as THREE.LineBasicMaterial), { opacity: 0.06, duration: 0.6, delay: 2.2 }));

    // ── resize ────────────────────────────────────────────────────────────────
    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);

    // ── animation loop ────────────────────────────────────────────────────────
    // Use performance.now() for dt so clock.getElapsedTime() doesn't consume
    // the delta (calling getElapsedTime() then getDelta() gives dt ≈ 0).
    let lastMs = performance.now();
    let elapsed = 0;
    let raf: number;

    const animate = () => {
      raf = requestAnimationFrame(animate);
      const nowMs = performance.now();
      const dt = Math.min((nowMs - lastMs) / 1000, 0.05); // cap at 50 ms
      lastMs = nowMs;
      elapsed += dt;
      const t = elapsed;
      ctrl.update();

      if (!drillExiting) {
        ringGroups.forEach((rg, i) => { rg.rotation.y += RING_DEFS[i].speed * dt; });
      }

      const cp = 1 + Math.sin(t * 2) * 0.08;
      centreMesh.scale.set(cp, cp, cp);
      centreGlow.scale.set(5 + Math.sin(t * 1.5) * 0.6, 5 + Math.sin(t * 1.5) * 0.6, 1);
      wireMesh.rotation.y -= dt * 0.2;
      wireMesh.rotation.x -= dt * 0.12;

      verticalPulseRings.forEach((pr, i) => {
        const phase = ((t * 0.05 + i * 0.2) % 1 + 1) % 1;
        const s = 1 + phase * 38;
        pr.scale.set(s, s, s);
        (pr.material as THREE.MeshBasicMaterial).opacity = drillActive || drillExiting
          ? 0
          : Math.max(0, (1 - phase) * 0.15);
      });

      scene.children.forEach(c => {
        if (c.userData.isStars) { c.rotation.y += dt * 0.0015; c.rotation.x += dt * 0.0008; }
      });
      nebulaSprites.forEach(s => {
        s.position.x += Math.sin(t * 0.05 + s.position.z) * 0.003;
        s.position.y += Math.cos(t * 0.04 + s.position.x) * 0.002;
      });

      nodeMeshes.forEach((m, i) => {
        if (m === selectedMesh || m === hoveredMesh) return;
        const nd  = NODES[i];
        const rc  = RING_DEFS[nd.ri];
        const fr  = rc.radius + Math.sin(t * 0.7 + i * 1.1) * 0.06;
        m.position.x = fr * Math.cos(nd.ang);
        m.position.z = fr * Math.sin(nd.ang);
        m.position.y = Math.sin(t * 0.5 + i * 0.9) * 0.04;
        nodeGlows[i].position.copy(m.position);
        nodeImpactGlows[i].position.copy(m.position);
      });

      NODES.forEach((_, i) => updateConnection(i));

      pulseDots.forEach((pd, i) => {
        const curve = connCurves[i];
        if (!curve) return;
        const v       = ringVisible[pd.ri];
        const isCentS = selectedMesh === "centre";
        const spd     = pd.speed;
        const tt      = ((elapsed * spd + pd.phase) % 1 + 1) % 1;
        const pt      = curve.getPoint(tt);
        pd.dot.position.copy(pt);
        const arrivalFade = 1 - THREE.MathUtils.smoothstep(tt, 0.72, 0.98);
        const baseOpacity = isCentS ? 0.5 : v ? 0.45 : 0;
        const targetOp = drillActive || drillExiting ? 0 : baseOpacity * arrivalFade;
        const dotMat   = pd.dot.material as THREE.MeshBasicMaterial;
        const glowMat  = pd.dotGlow.material as THREE.SpriteMaterial;
        dotMat.opacity  += (targetOp - dotMat.opacity) * 0.1;
        glowMat.opacity += (targetOp * 0.6 - glowMat.opacity) * 0.1;
        const impactGlow = nodeImpactGlows[i];
        const impact = Math.sin(THREE.MathUtils.clamp((tt - 0.82) / 0.18, 0, 1) * Math.PI);
        const cur = (impactGlow.userData.impact as number | undefined) ?? 0;
        const eased = cur + ((v && !drillActive && !drillExiting ? impact : 0) - cur) * 0.22;
        impactGlow.userData.impact = eased;
        (impactGlow.material as THREE.SpriteMaterial).opacity = eased * 0.9;
        const is = 2.4 + eased * 2.2;
        impactGlow.scale.set(is, is, 1);
      });

      // slowly rotate drill group
      if (drillActive && drillGroup) {
        drillGroup.rotation.y += dt * 0.18;
        // hero pulse
        if (drillHeroMesh) {
          const hp = 3.5 + Math.sin(t * 2.2) * 0.12;
          drillHeroMesh.scale.set(hp, hp, hp);
        }
      }

      pl1.position.x = Math.cos(t * 0.15) * 18;
      pl1.position.z = Math.sin(t * 0.15) * 18;
      pl2.position.x = Math.cos(t * 0.1 + 2) * 14;
      pl2.position.z = Math.sin(t * 0.1 + 2) * 14;

      updateLabels();
      renderer.render(scene, camera);
    };
    animate();

    // ── cleanup ───────────────────────────────────────────────────────────────
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointermove",  onPointerMove);
      canvas.removeEventListener("pointerdown",  onPointerDown);
      canvas.removeEventListener("pointerup",    onPointerUp);
      window.removeEventListener("resize", onResize);
      // Kill all GSAP tweens targeting Three.js objects so StrictMode's
      // second invocation doesn't inherit stale tweens from the first run.
      gsap.killTweensOf(camera.position);
      gsap.killTweensOf(centreMesh.scale);
      gsap.killTweensOf(wireMesh.scale);
      gsap.killTweensOf(centreGlow.material);
      nodeMeshes.forEach((m, i) => {
        gsap.killTweensOf(m.scale);
        gsap.killTweensOf(nodeGlows[i].material);
      });
      connLines.forEach(cl => gsap.killTweensOf(cl.material));
      ctrl.dispose();
      renderer.dispose(); // releases WebGL context; canvas element stays (React owns it)
      while (lblc.firstChild) lblc.removeChild(lblc.firstChild);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFilter = (f: string) => {
    setActiveFilter(f);
    applyFilterFn.current(f);
  };

  // ─── render ────────────────────────────────────────────────────────────────

  const CARD: React.CSSProperties = {
    background: "rgba(10,11,16,0.92)",
    backdropFilter: "blur(20px)",
    border: "1px solid rgba(255,255,255,0.05)",
  };
  const KBD: React.CSSProperties = {
    padding: "1px 5px", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 3,
    background: "rgba(255,255,255,0.02)", fontFamily: "'JetBrains Mono', monospace", fontSize: "0.58rem",
  };

  return (
    <div style={{
      position: "relative", width: "100%", height: "100%",
      overflow: "hidden", background: "#08090d",
      fontFamily: "'Hanken Grotesk', 'Space Grotesk', system-ui, sans-serif",
      color: "#e8e4dc",
    }}>
      {/* THREE canvas — persistent canvas element avoids double WebGL context in StrictMode */}
      <div ref={mountRef} style={{ position: "absolute", inset: 0 }}>
        <canvas
          ref={canvasRef}
          style={{ position: "absolute", inset: 0, display: "block",
                   cursor: hovering ? "pointer" : "grab" }}
        />
      </div>

      {/* Label container */}
      <div ref={lblcRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }} />

      {/* Tooltip */}
      <div ref={ttpRef} style={{
        position: "absolute", zIndex: 20, padding: "7px 12px",
        background: "rgba(10,11,16,0.92)", backdropFilter: "blur(12px)",
        border: "1px solid rgba(255,255,255,0.05)", borderRadius: 7, fontSize: "0.72rem",
        pointerEvents: "none", opacity: 0, transform: "translateY(4px)",
        transition: "opacity 0.15s, transform 0.1s", whiteSpace: "nowrap",
      }}>
        <div className="core-ttp-name" style={{ fontWeight: 600 }} />
        <div className="core-ttp-sub"  style={{ fontSize: "0.58rem", color: "rgba(232,228,220,0.45)", marginTop: 1 }} />
      </div>

      {/* ── header ── */}
      <header style={{
        position: "absolute", top: 0, left: 0, right: 0, zIndex: 10,
        padding: "16px 24px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        background: "linear-gradient(to bottom, rgba(8,9,13,0.95) 0%, rgba(8,9,13,0.5) 60%, transparent)",
        flexWrap: "wrap", gap: 10, pointerEvents: "none",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, pointerEvents: "auto" }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10, flexShrink: 0,
            background: "linear-gradient(135deg, #C9A84C, #8a6d2b)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "0.85rem", color: "#fff", fontWeight: 700,
          }}>F</div>
          <div>
            <div style={{ fontSize: "1.1rem", fontWeight: 700, letterSpacing: "0.02em" }}>
              THE <span style={{ color: "#C9A84C" }}>FOUNDATION</span>
            </div>
            <div style={{ fontSize: "0.62rem", color: "#706a60", fontFamily: "'JetBrains Mono', monospace", letterSpacing: "0.04em", marginTop: 1 }}>
              // core architecture visualization
            </div>
          </div>
        </div>

        {!isDrilled && (
          <nav style={{ display: "flex", gap: 5, flexWrap: "wrap", pointerEvents: "auto" }}>
            {([
              { f: "all", label: "All",          dot: null },
              { f: "0",   label: "Intelligence", dot: "#E8924C" },
              { f: "1",   label: "Operations",   dot: "#4C9BE8" },
              { f: "2",   label: "Content",      dot: "#4CE89B" },
              { f: "3",   label: "AI Tools",     dot: "#9B4CE8" },
            ] as const).map(({ f, label, dot }) => {
              const on = activeFilter === f;
              return (
                <button key={f} onClick={() => handleFilter(f)} style={{
                  padding: "5px 12px",
                  border: `1px solid ${on ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.05)"}`,
                  borderRadius: 18,
                  background: on ? "rgba(10,11,16,0.92)" : "rgba(10,11,16,0.6)",
                  color: on ? "#e8e4dc" : "#706a60",
                  fontFamily: "inherit", fontSize: "0.68rem", cursor: "pointer",
                  display: "inline-flex", alignItems: "center", gap: 6,
                  backdropFilter: "blur(10px)",
                  boxShadow: on ? "0 0 14px rgba(201,168,76,0.12)" : "none",
                  transition: "all 0.2s", outline: "none",
                }}>
                  {dot
                    ? <span style={{ width: 6, height: 6, borderRadius: "50%", background: dot, display: "inline-block" }} />
                    : <span style={{ fontSize: "0.65rem" }}>⊕</span>
                  }
                  {label}
                </button>
              );
            })}
          </nav>
        )}

        {isDrilled && (
          <div style={{
            pointerEvents: "auto", display: "flex", alignItems: "center", gap: 8,
            padding: "6px 14px", background: "rgba(10,11,16,0.85)", borderRadius: 20,
            border: "1px solid rgba(255,255,255,0.06)", fontSize: "0.68rem", color: MUTED,
          }}>
            <span style={{ fontSize: "0.9rem" }}>🔭</span>
            <span>Exploring deeper layer — click a component node or use the panel</span>
            <button
              onClick={() => drillOutFn.current()}
              style={{
                background: "rgba(201,168,76,0.08)", border: "1px solid rgba(201,168,76,0.25)",
                borderRadius: 8, color: "#C9A84C", cursor: "pointer", padding: "2px 10px",
                fontSize: "0.65rem", fontFamily: "inherit", transition: "all 0.2s",
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(201,168,76,0.18)"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(201,168,76,0.08)"; }}
            >↑ Surface</button>
          </div>
        )}
      </header>

      {/* ── info panel ── */}
      <aside style={{
        position: "absolute",
        top: 72, right: panel ? 16 : -400,
        width: 330, maxHeight: "calc(100% - 90px)",
        zIndex: 10, ...CARD, borderRadius: 14, padding: 22,
        overflowY: "auto", transition: "right 0.4s cubic-bezier(0.22,1,0.36,1)",
      }}>
        <button
          onClick={() => {
            if (panel?.kind === "drill") drillOutFn.current();
            else deselectFn.current();
          }}
          style={{
            position: "absolute", top: 12, right: 12, width: 26, height: 26,
            border: "1px solid rgba(255,255,255,0.05)", borderRadius: "50%",
            background: "none", color: "#706a60", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.7rem",
          }}
        >✕</button>

        {panel?.kind === "centre" && <CentrePanel onSelect={id => selectFn.current(id)} />}
        {panel?.kind === "node"   && (
          <NodePanel
            nd={panel.nd}
            onSelect={id => selectFn.current(id)}
            onDrillIn={(nd, child) => drillInFn.current(nd, child)}
          />
        )}
        {panel?.kind === "drill" && (
          <DrillPanel
            parentNd={panel.parentNd}
            childNd={panel.childNd}
            onBack={() => drillOutFn.current()}
            onSelectChild={c => setDrillChildFn.current(c)}
          />
        )}
      </aside>

      {/* ── drag / scroll hints (bottom-left) ── */}
      <div style={{
        position: "absolute", bottom: 18, left: 18, zIndex: 10,
        fontSize: "0.6rem", color: "#706a60", textAlign: "left",
        lineHeight: 2, fontFamily: "'JetBrains Mono', monospace",
      }}>
        <span style={KBD}>Drag</span> Rotate<br />
        <span style={KBD}>Scroll</span> Zoom
      </div>

      {/* ── stats bar ── */}
      <div style={{
        position: "absolute", bottom: 18, left: "50%", transform: "translateX(-50%)",
        zIndex: 10, display: "flex", gap: 24, padding: "9px 22px",
        ...CARD, borderRadius: 9,
      }}>
        {([
          { val: "19",   label: "Modules",       color: "#C9A84C" },
          { val: "19",   label: "Connections",   color: "#4C9BE8" },
          { val: "4",    label: "Orbital Rings", color: "#4CE89B" },
          { val: "200+", label: "AI Agents",     color: "#9B4CE8" },
        ]).map(({ val, label, color }) => (
          <div key={label}>
            <div style={{ fontSize: "0.95rem", fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", textAlign: "center", color }}>{val}</div>
            <div style={{ fontSize: "0.53rem", color: "#706a60", textTransform: "uppercase", letterSpacing: "0.05em", textAlign: "center" }}>{label}</div>
          </div>
        ))}
      </div>

      {/* ── controls hint ── */}
      <div style={{
        position: "absolute", bottom: 18, right: 18, zIndex: 10,
        fontSize: "0.6rem", color: "#706a60", textAlign: "right",
        lineHeight: 2, fontFamily: "'JetBrains Mono', monospace",
      }}>
        <span style={KBD}>Click</span> {isDrilled ? "Inspect" : "Select / Drill ↓"}
        <button
          onClick={() => resetViewFn.current()}
          style={{
            display: "block", marginTop: 6, padding: "3px 8px",
            border: "1px solid rgba(255,255,255,0.05)", borderRadius: 4,
            background: "none", color: "#706a60", cursor: "pointer",
            fontFamily: "inherit", fontSize: "0.58rem", transition: "all 0.2s",
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "#C9A84C"; (e.currentTarget as HTMLButtonElement).style.color = "#C9A84C"; }}
          onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(255,255,255,0.05)"; (e.currentTarget as HTMLButtonElement).style.color = "#706a60"; }}
        >Reset View</button>
      </div>
    </div>
  );
}
