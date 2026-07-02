import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { Agent, Division } from "@founder/shared";
import { config } from "../config.js";
import { dbo } from "../db.js";

// Lightweight loader for the agency-agents repository. Each division is a top-level
// directory of markdown files; each file has YAML frontmatter (name/description/color/
// emoji/vibe) and a body that is the agent's persona/system prompt.

interface DivisionMeta {
  label: string;
  icon: string;
  color: string;
}

const NON_DIVISION = new Set([
  "integrations",
  "strategy",
  "examples",
  "scripts",
  ".git",
  "node_modules",
]);

let agents: Agent[] = [];
let divisions: Division[] = [];
const byId = new Map<string, Agent>();

function loadDivisionsMeta(): Record<string, DivisionMeta> {
  const file = path.join(config.agentsDir, "divisions.json");
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    return raw.divisions ?? {};
  } catch {
    return {};
  }
}

export function loadAgents(): void {
  agents = [];
  divisions = [];
  byId.clear();

  if (!fs.existsSync(config.agentsDir)) {
    console.warn(`[agents] directory not found: ${config.agentsDir}`);
    return;
  }

  const meta = loadDivisionsMeta();
  const dirs = fs
    .readdirSync(config.agentsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !NON_DIVISION.has(d.name));

  for (const dir of dirs) {
    const divId = dir.name;
    const divPath = path.join(config.agentsDir, divId);
    const files = fs.readdirSync(divPath).filter((f) => f.endsWith(".md"));
    let count = 0;

    for (const file of files) {
      const full = path.join(divPath, file);
      const raw = fs.readFileSync(full, "utf8");
      const parsed = matter(raw);
      const fm = parsed.data as Record<string, unknown>;
      if (!fm.name) continue; // skip non-agent docs (playbooks, etc.)

      const id = file.replace(/\.md$/, "");
      const agent: Agent = {
        id,
        name: String(fm.name),
        division: divId,
        description: String(fm.description ?? ""),
        color: String(fm.color ?? meta[divId]?.color ?? "#888"),
        emoji: String(fm.emoji ?? "🤖"),
        vibe: String(fm.vibe ?? ""),
        persona: parsed.content.trim(),
        tools: divId === "engineering"
          ? ["sandbox_exec", "git_lifecycle", "browser_control", "read_file", "write_file"]
          : divId === "testing"
            ? ["browser_control", "desktop_control", "sandbox_exec", "read_file", "write_file"]
          : ["gis", "finance"].includes(divId)
            ? ["sandbox_exec", "read_file", "write_file"]
            : undefined,
      };
      agents.push(agent);
      byId.set(id, agent);
      count++;
    }

    if (count > 0) {
      const m = meta[divId];
      divisions.push({
        id: divId,
        label: m?.label ?? divId,
        icon: m?.icon ?? "Box",
        color: m?.color ?? "#888",
        agentCount: count,
      });
    }
  }

  divisions.sort((a, b) => a.label.localeCompare(b.label));
  agents.sort((a, b) => a.name.localeCompare(b.name));
  console.log(
    `[agents] loaded ${agents.length} agents across ${divisions.length} divisions`,
  );
}

// Founder edits are stored as overrides in the JSON store and merged on top of the file-loaded
// base. The original markdown is never mutated, so "restore" simply clears the override.
function applyOverride(base: Agent): Agent {
  const ov = dbo.getAgentOverride(base.id);
  if (!ov) return base;
  return { ...base, ...ov, id: base.id, edited: true };
}

export const getAgents = (): Agent[] => agents.map(applyOverride);
export const getDivisions = (): Division[] => divisions;
export const getAgent = (id: string): Agent | undefined => {
  const base = byId.get(id);
  return base ? applyOverride(base) : undefined;
};
/** The pristine, file-loaded version (used to restore after an edit). */
export const getBaseAgent = (id: string): Agent | undefined => byId.get(id);

/** A compact catalog string the orchestrator uses to pick a crew. */
export function agentCatalog(): string {
  return getAgents()
    .map((a) => `- ${a.id} | ${a.name} (${a.division}): ${a.description}`)
    .join("\n");
}

export interface CreateAgentInput {
  name: string;
  division: string;
  /** Label for a brand-new division; omit when using an existing one. */
  divisionLabel?: string;
  /** Hex color for a brand-new division, e.g. "#6366f1". */
  divisionColor?: string;
  emoji?: string;
  vibe?: string;
  description?: string;
  persona?: string;
  tools?: string[];
  avatarUrl?: string;
}

/** Upsert a division entry in divisions.json (creates the key if absent). */
function addDivisionEntry(id: string, label: string, color: string): void {
  const file = path.join(config.agentsDir, "divisions.json");
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!raw.divisions) raw.divisions = {};
    if (!raw.divisions[id]) {
      raw.divisions[id] = { label, icon: "Sparkles", color };
      fs.writeFileSync(file, JSON.stringify(raw, null, 2), "utf8");
    }
  } catch {
    fs.writeFileSync(file, JSON.stringify({ divisions: { [id]: { label, icon: "Sparkles", color } } }, null, 2), "utf8");
  }
}

/**
 * Write a new agent markdown file to disk, then reload the in-memory registry.
 * Returns the freshly-created Agent or throws on conflict / invalid input.
 */
export function createAgent(input: CreateAgentInput): Agent {
  const { name, division } = input;
  if (!name?.trim()) throw new Error("name is required.");
  if (!division?.trim()) throw new Error("division is required.");

  const divSlug = division.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const divDir = path.join(config.agentsDir, divSlug);
  fs.mkdirSync(divDir, { recursive: true });

  // If caller provided a label/color for a new division, persist it.
  if (input.divisionLabel?.trim()) {
    addDivisionEntry(divSlug, input.divisionLabel.trim(), input.divisionColor?.trim() || "#6366f1");
  }

  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const filePath = path.join(divDir, `${slug}.md`);
  if (fs.existsSync(filePath)) {
    throw new Error(`An agent named "${slug}.md" already exists in "${divSlug}". Choose a different name.`);
  }

  const fmLines = [
    `name: ${JSON.stringify(name.trim())}`,
    `description: ${JSON.stringify((input.description ?? "").trim())}`,
    `emoji: ${JSON.stringify((input.emoji ?? "🤖").trim())}`,
    `vibe: ${JSON.stringify((input.vibe ?? "").trim())}`,
    ...(input.avatarUrl?.trim() ? [`avatarUrl: ${JSON.stringify(input.avatarUrl.trim())}`] : []),
  ];
  const body = (input.persona ?? "").trim();
  fs.writeFileSync(filePath, `---\n${fmLines.join("\n")}\n---\n\n${body}`, "utf8");

  loadAgents();

  const created = getAgent(slug);
  if (!created) throw new Error("Agent was written but could not be reloaded — check the agents directory.");

  if (Array.isArray(input.tools) && input.tools.length > 0) {
    dbo.setAgentOverride(slug, { tools: input.tools.filter((t) => typeof t === "string") } as any);
  }

  return created;
}
