import { nanoid } from "nanoid";
import type { Artifact, EntityType, KnowledgeEdge, KnowledgeNode } from "@founder/shared";
import { dbo } from "../db.js";
import { chat } from "../providers/engine.js";
import { getSettings } from "../settings.js";

// GraphRAG — extract named entities and relationships from mission artifacts,
// persist them as a lightweight knowledge graph, and inject a 1-hop neighborhood
// summary into agent prompts when graphRagEnabled is set in settings.
//
// No embeddings required — uses the same LLM that runs tasks. Runs fire-and-forget
// after mission completion alongside the memory extractor.

interface ExtractedEntity {
  label: string;
  type: EntityType;
  description: string;
}

interface ExtractedRelation {
  from: string;
  to: string;
  relation: string;
}

interface ExtractionResult {
  entities: ExtractedEntity[];
  relations: ExtractedRelation[];
}

const EXTRACT_SYSTEM = `You are an entity extraction system for an AI agency knowledge graph.

Given mission artifacts, extract named entities and the relationships between them.

Entity types: person, company, technology, concept, product, methodology, other

Return ONLY a valid JSON object — no prose, no markdown fences:
{
  "entities": [{"label":"<canonical name>","type":"<type>","description":"<one sentence>"}],
  "relations": [{"from":"<entity label>","to":"<entity label>","relation":"<verb phrase>"}]
}

Keep labels canonical and short (e.g. "React" not "React.js library", "OpenAI" not "the OpenAI company").
Only include entities that are meaningfully present in the artifacts.
Keep relation verb phrases concise: "uses", "built_by", "competes_with", "integrates_with", "implements", "depends_on".
Extract 5–15 entities and 3–10 relations maximum.`;

const VALID_TYPES = new Set<string>(["person","company","technology","concept","product","methodology","other"]);

export async function extractEntities(artifact: Artifact, missionId: string): Promise<void> {
  const settings = getSettings();
  if (!settings.graphRagEnabled) return;

  try {
    const snippet = artifact.content.slice(0, 3000);
    const user = `ARTIFACT TITLE: ${artifact.title}\nAGENT: ${artifact.agentName}\n\nCONTENT:\n${snippet}\n\nExtract entities and relations. Return JSON only.`;

    const result = await chat({
      model: settings.defaultModel,
      system: EXTRACT_SYSTEM,
      user,
      maxTokens: 800,
    });

    const raw = result.text.trim();
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start === -1 || end === -1) return;

    let parsed: ExtractionResult;
    try {
      parsed = JSON.parse(raw.slice(start, end + 1));
    } catch {
      console.warn("[graph] entity extraction JSON parse failed for artifact", artifact.id);
      return;
    }

    const now = Date.now();
    // Build a label → node id map for edge resolution.
    const labelToId = new Map<string, string>();

    for (const e of parsed.entities ?? []) {
      if (!e.label?.trim() || !VALID_TYPES.has(e.type)) continue;
      const node: KnowledgeNode = {
        id: nanoid(),
        label: String(e.label).trim().slice(0, 80),
        type: e.type as EntityType,
        description: String(e.description ?? "").slice(0, 200),
        missionIds: [missionId],
        updatedAt: now,
      };
      const saved = dbo.upsertNode(node);
      labelToId.set(node.label.toLowerCase(), saved.id);
    }

    for (const r of parsed.relations ?? []) {
      const fromId = labelToId.get(String(r.from ?? "").toLowerCase().trim());
      const toId = labelToId.get(String(r.to ?? "").toLowerCase().trim());
      if (!fromId || !toId || fromId === toId) continue;
      const edge: KnowledgeEdge = {
        id: nanoid(),
        fromId,
        toId,
        relation: String(r.relation ?? "related_to").slice(0, 60),
        missionIds: [missionId],
        updatedAt: now,
      };
      dbo.upsertEdge(edge);
    }

    console.log(`[graph] extracted ${parsed.entities?.length ?? 0} entities from artifact "${artifact.title}"`);
  } catch (err) {
    console.error("[graph] extraction failed:", err);
  }
}

// Tokenize for simple lexical matching (same stop-word filter as retriever.ts).
const STOP = new Set([
  "the","a","an","is","are","was","were","to","of","in","on","at","for",
  "with","by","from","and","or","not","it","this","that","we","you","how","what",
]);

function tokens(text: string): string[] {
  return text.toLowerCase().split(/\W+/).filter((w) => w.length > 2 && !STOP.has(w));
}

/**
 * Find nodes whose label/description overlaps the query, expand 1 hop,
 * and return a compact text block for injection into agent prompts.
 */
export function buildGraphContext(query: string, limit = 6): string {
  if (!getSettings().graphRagEnabled) return "";

  const nodes = dbo.listNodes();
  if (nodes.length === 0) return "";

  const qt = tokens(query);
  if (qt.length === 0) return "";

  // Score each node by query overlap.
  const scored = nodes.map((n) => {
    const nt = tokens(`${n.label} ${n.description}`);
    const ntSet = new Set(nt);
    const overlap = qt.filter((t) => ntSet.has(t)).length;
    return { node: n, score: overlap / qt.length };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);

  if (scored.length === 0) return "";

  const seedIds = scored.map((x) => x.node.id);
  const { nodes: neighborhood, edges } = dbo.getNeighborhood(seedIds);

  // Index nodes for edge label lookup.
  const nodeById = new Map(neighborhood.map((n) => [n.id, n]));

  const lines: string[] = [];
  for (const n of neighborhood) {
    const outEdges = edges.filter((e) => e.fromId === n.id);
    const relations = outEdges
      .map((e) => {
        const target = nodeById.get(e.toId);
        return target ? `${e.relation} → ${target.label}` : null;
      })
      .filter(Boolean)
      .join("; ");
    lines.push(`- ${n.label} [${n.type}]: ${n.description}${relations ? ` (${relations})` : ""}`);
  }

  return lines.join("\n");
}
