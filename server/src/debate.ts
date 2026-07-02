import type { Agent, DebateParticipant, DebateStreamEvent } from "@founder/shared";
import { getAgents } from "./agents/registry.js";
import { chat } from "./providers/engine.js";
import { getSettings } from "./settings.js";

export interface DebateConfig {
  question: string;
  agentIds?: string[];
  rounds?: number;
  model?: string;
}

const AUTO_SELECT_DIVISIONS = [
  "engineering", "marketing", "product", "security", "finance", "design",
  "academic", "sales",
];

function pickParticipants(all: Agent[], agentIds?: string[]): Agent[] {
  if (agentIds && agentIds.length >= 2) {
    return agentIds
      .map(id => all.find(a => a.id === id))
      .filter((a): a is Agent => Boolean(a))
      .slice(0, 6);
  }
  // Auto-select: one diverse agent per division, 4 total
  const picked: Agent[] = [];
  for (const div of AUTO_SELECT_DIVISIONS) {
    const agent = all.find(a => a.division === div);
    if (agent) picked.push(agent);
    if (picked.length === 4) break;
  }
  return picked;
}

function buildPrompt(round: number, rounds: number, question: string, previousContext: string): string {
  if (round === 1) {
    return `You are participating in a structured multi-round debate. The question is:\n\n"${question}"\n\nState your position clearly from your professional perspective. Argue for it with specific reasoning from your domain. Be direct and confident. Write 2–3 focused paragraphs.`;
  }
  if (round < rounds) {
    return `You are in round ${round} of a structured debate on:\n\n"${question}"\n\nPrevious arguments:\n${previousContext}\n\nChallenge the weakest points raised by others, acknowledge valid points you agree with, and refine your position based on what you've heard. Be specific and sharp. Write 2–3 paragraphs.`;
  }
  return `This is the final round of a structured debate on:\n\n"${question}"\n\nPrevious arguments:\n${previousContext}\n\nMake your strongest closing argument. Summarize the core of your position, acknowledge what you've genuinely learned, and end with a decisive stance. Write 1–2 paragraphs.`;
}

export async function runDebate(
  config: DebateConfig,
  emit: (event: DebateStreamEvent) => void,
): Promise<void> {
  const settings = getSettings();
  const model = config.model ?? settings.defaultModel;
  const rounds = Math.min(3, Math.max(1, config.rounds ?? 2));

  const all = getAgents();
  const participants = pickParticipants(all, config.agentIds);
  if (participants.length < 2) throw new Error("Need at least 2 participants for a debate");

  const publicParticipants: DebateParticipant[] = participants.map(a => ({
    id: a.id, name: a.name, emoji: a.emoji, color: a.color, division: a.division,
  }));

  emit({ type: "debate.started", participants: publicParticipants, rounds, question: config.question });

  // Round arguments storage: round → agentId → text
  const history: Record<number, Record<string, string>> = {};

  for (let round = 1; round <= rounds; round++) {
    emit({ type: "round.start", round, total: rounds });
    history[round] = {};

    const previousContext = Object.entries(history)
      .filter(([r]) => +r < round)
      .map(([r, args]) =>
        `— Round ${r} —\n` +
        Object.entries(args)
          .map(([id, text]) => {
            const p = participants.find(pp => pp.id === id);
            return `${p?.name ?? id}: ${text}`;
          })
          .join("\n\n"),
      )
      .join("\n\n");

    const userPrompt = buildPrompt(round, rounds, config.question, previousContext);

    // Run all agents in parallel within the round
    await Promise.allSettled(
      participants.map(async agent => {
        emit({ type: "argument.start", agentId: agent.id });
        let text = "";
        try {
          await chat({
            model,
            system: agent.persona,
            user: userPrompt,
            maxTokens: 600,
            onDelta: chunk => {
              text += chunk;
              emit({ type: "argument.delta", agentId: agent.id, chunk });
            },
          });
        } catch {
          // If one agent fails, surface a short error as their argument
          text = "(This participant was unable to respond.)";
          emit({ type: "argument.delta", agentId: agent.id, chunk: text });
        }
        history[round][agent.id] = text;
        emit({ type: "argument.done", agentId: agent.id, text });
      }),
    );
  }

  // Moderator synthesis
  emit({ type: "synthesis.start" });

  const allFormatted = Object.entries(history)
    .map(([r, args]) =>
      `=== Round ${r} ===\n` +
      Object.entries(args)
        .map(([id, text]) => {
          const p = participants.find(pp => pp.id === id);
          return `**${p?.name ?? id} (${p?.division ?? ""}):**\n${text}`;
        })
        .join("\n\n"),
    )
    .join("\n\n");

  let synthesis = "";
  await chat({
    model,
    system:
      "You are a neutral, incisive debate moderator. Your synthesis cuts through noise to extract signal: what actually matters, where minds changed, what remains unresolved.",
    user:
      `Debate question: "${config.question}"\n\n${allFormatted}\n\n` +
      `Synthesize this debate:\n` +
      `1. **Points of agreement** — what did participants converge on?\n` +
      `2. **Core disagreements** — what fundamental tensions remain?\n` +
      `3. **Strongest argument** — which participant made the most compelling case and why?\n` +
      `4. **Emerging consensus** — if a decision had to be made right now, what would it be?\n\n` +
      `Be direct. Avoid diplomatic vagueness.`,
    maxTokens: 900,
    onDelta: chunk => {
      synthesis += chunk;
      emit({ type: "synthesis.delta", chunk });
    },
  });

  emit({ type: "synthesis.done", text: synthesis });
  emit({ type: "debate.complete" });
}
