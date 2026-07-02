export interface ChatMessage { role: "user" | "assistant"; content: string; }
export interface StreamResult { text: string; tokensIn: number; tokensOut: number; costUsd: number; }
export interface FusionModelResult { model: string; text: string; costUsd: number; }
export interface FusionDoneResult extends StreamResult { modelCount: number; models: FusionModelResult[]; }

export async function streamFusion(
  models: string[],
  system: string,
  messages: ChatMessage[],
  onModelResult: (result: FusionModelResult) => void,
  onDelta: (chunk: string) => void,
  onDone: (result: FusionDoneResult) => void,
  onError: (err: string) => void,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/chat/fusion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ models, system, messages }),
    });
  } catch (err: any) {
    onError(err?.message ?? "Network error");
    return;
  }
  if (!res.ok || !res.body) { onError(`Request failed: ${res.status} ${res.statusText}`); return; }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let eventType = "";
  const modelResults: FusionModelResult[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("event: ")) { eventType = line.slice(7).trim(); continue; }
      if (line.startsWith("data: ")) {
        try {
          const data = JSON.parse(line.slice(6));
          if (eventType === "model_result") { const r = data as FusionModelResult; modelResults.push(r); onModelResult(r); }
          else if (eventType === "delta") onDelta(data.chunk ?? "");
          else if (eventType === "done") onDone({ ...data, models: modelResults });
          else if (eventType === "error") onError(data.error ?? "Unknown error");
        } catch { /* ignore */ }
      }
    }
  }
}

export async function streamChat(
  model: string,
  system: string,
  messages: ChatMessage[],
  onDelta: (chunk: string) => void,
  onDone: (result: StreamResult) => void,
  onError: (err: string) => void,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, system, messages }),
    });
  } catch (err: any) {
    onError(err?.message ?? "Network error");
    return;
  }
  if (!res.ok || !res.body) {
    onError(`Request failed: ${res.status} ${res.statusText}`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let eventType = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("event: ")) { eventType = line.slice(7).trim(); continue; }
      if (line.startsWith("data: ")) {
        try {
          const data = JSON.parse(line.slice(6));
          if (eventType === "delta") onDelta(data.chunk ?? "");
          else if (eventType === "done") onDone(data);
          else if (eventType === "error") onError(data.error ?? "Unknown error");
        } catch { /* ignore bad JSON */ }
      }
    }
  }
}
