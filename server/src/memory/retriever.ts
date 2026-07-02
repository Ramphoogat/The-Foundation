import type { MemoryNote } from "@founder/shared";
import { dbo } from "../db.js";

// Lexical relevance retrieval — no embeddings, no external deps.
// Scores each memory by: word overlap with query (65%) + importance (25%) + recency (10%).
// Fast enough to run synchronously for every agent task.

const STOP_WORDS = new Set([
  "the","a","an","is","are","was","were","be","been","being","have","has","had",
  "do","does","did","will","would","could","should","may","might","shall","can",
  "to","of","in","on","at","for","with","by","from","as","that","this","these",
  "those","and","or","but","not","it","its","they","their","we","our","you","your",
  "he","she","him","her","who","what","when","where","why","how","all","any","both",
  "each","more","most","other","some","such","than","then","too","very","just","also",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function lexicalScore(memory: MemoryNote, queryTokens: string[]): number {
  if (queryTokens.length === 0) return 0;
  const memText = `${memory.title} ${memory.content} ${(memory.tags ?? []).join(" ")}`;
  const memTokens = new Set(tokenize(memText));
  const overlap = queryTokens.filter((t) => memTokens.has(t)).length;
  return overlap / queryTokens.length;
}

// Exponential decay: score ≈1.0 at creation, ≈0.5 after 30 days, ≈0.1 after 100 days.
function recencyScore(createdAt: number): number {
  const ageDays = (Date.now() - createdAt) / 86_400_000;
  return Math.exp(-ageDays / 43.3);
}

function score(memory: MemoryNote, queryTokens: string[]): number {
  return (
    lexicalScore(memory, queryTokens) * 0.65 +
    (memory.importance ?? 0.5) * 0.25 +
    recencyScore(memory.createdAt) * 0.10
  );
}

/**
 * Retrieve the most relevant memories for the given agent and task context.
 * Replaces the old `dbo.memoriesFor(agentId)` all-or-nothing fetch.
 */
export function retrieveRelevantMemories(
  query: string,
  agentId: string,
  limit = 8,
): MemoryNote[] {
  const candidates = dbo.memoriesFor(agentId); // global + agent-scoped
  if (candidates.length === 0) return [];

  // No query? Return most important + most recent.
  if (!query.trim()) {
    return candidates
      .sort((a, b) => (b.importance ?? 0.5) - (a.importance ?? 0.5))
      .slice(0, limit);
  }

  const queryTokens = tokenize(query);
  return candidates
    .map((m) => ({ memory: m, s: score(m, queryTokens) }))
    .filter(({ s }) => s > 0.02) // drop completely irrelevant entries
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ memory }) => memory);
}

/**
 * Full-text search across ALL memories (for the UI search bar).
 * Not scope-filtered — searches everything.
 */
export function searchAllMemories(query: string, limit = 100): MemoryNote[] {
  const all = dbo.listMemories();
  if (!query.trim()) return all.slice(0, limit);
  const queryTokens = tokenize(query);
  return all
    .map((m) => ({ memory: m, s: score(m, queryTokens) }))
    .filter(({ s }) => s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ memory }) => memory);
}
