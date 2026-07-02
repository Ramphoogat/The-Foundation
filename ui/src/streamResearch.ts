import type { ResearchStreamEvent } from "@founder/shared";
import { getAuthToken } from "./api";

export async function streamResearch(
  query: string,
  model: string,
  onEvent: (event: ResearchStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const token = getAuthToken();
  const response = await fetch("/api/research", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "X-Auth-Token": token } : {}),
    },
    body: JSON.stringify({ query, model }),
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body?.error ?? response.statusText);
  }
  if (!response.body) throw new Error("Research stream is unavailable.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      const data = frame.split("\n").find((line) => line.startsWith("data:"));
      if (!data) continue;
      onEvent(JSON.parse(data.slice(5).trim()) as ResearchStreamEvent);
    }
  }
}
