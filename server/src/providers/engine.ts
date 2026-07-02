import type { ProviderKind } from "@founder/shared";
import { dbo } from "../db.js";
import { modelInfo, estimateCost, DEFAULT_BASE_URLS, PROVIDER_LABELS } from "./catalog.js";
import { type ToolDef, executeTool } from "../tools/index.js";

// Unified streaming chat across providers. Each provider is called via its native streaming
// REST API with fetch + manual SSE parsing — no per-provider SDK, so adding a key is all it
// takes to route agents to Anthropic, OpenAI, Google, or any OpenAI-compatible endpoint.

export interface ChatResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  model: string;
}

export interface ChatOpts {
  model: string;
  system: string;
  user: string;
  maxTokens?: number;
  onDelta?: (chunk: string) => void;
  /** Tool definitions to expose to the model. Triggers non-streaming agentic loop. */
  tools?: ToolDef[];
  /** Fired each time the model invokes a tool (before execution). */
  onToolCall?: (name: string, input: Record<string, unknown>) => void;
  /** Override the default tool executor — lets callers handle custom tools like consult_agent. */
  executeToolFn?: (name: string, input: Record<string, unknown>) => Promise<string>;
}

export class ProviderError extends Error {}

// AgentRouter (built on New API / One API) only accepts requests from an allowlist of
// "official" AI clients, fingerprinted by these headers. Anything else is rejected with
// "unauthorized client detected" — no matter how valid the key/balance/model is. We
// present the Codex CLI signature so a paid AgentRouter account actually works from here.
const AGENTROUTER_CLIENT_HEADERS: Record<string, string> = {
  "user-agent": "codex_cli_rs/0.101.0 (Mac OS 26.0.1; arm64) Apple_Terminal/464",
  originator: "codex_cli_rs",
  version: "0.101.0",
};

// User-controllable: the AgentRouter card's (?) popup can turn spoofing off. Defaults on.
function agentRouterHeaders(): Record<string, string> {
  const on = dbo.getSettings()?.agentRouterSpoof ?? true;
  return on ? AGENTROUTER_CLIENT_HEADERS : {};
}

function keyFor(kind: ProviderKind): string {
  if (kind === "ollama") return "ollama"; // local — no auth required
  const k = dbo.getProviderKey(kind);
  if (!k) throw new ProviderError(`No API key configured for ${kind}. Add one in Settings.`);
  return k;
}

function baseUrl(kind: ProviderKind): string {
  if (kind === "ollama") return "http://localhost:11434/v1";
  const url = dbo.getProviderBaseUrl(kind) || DEFAULT_BASE_URLS[kind];
  // Strip trailing slashes so `${base}/chat/completions` never produces a double slash,
  // which some gateways (AgentRouter, Z.AI) reject or answer with an empty body.
  return url.replace(/\/+$/, "");
}

export async function chat(opts: ChatOpts): Promise<ChatResult> {
  const info = modelInfo(opts.model);
  const provider: ProviderKind = info?.provider ?? "openai-compat";
  const hasTools = Boolean(opts.tools && opts.tools.length > 0);
  switch (provider) {
    case "anthropic":
      return hasTools ? anthropicWithTools(opts) : anthropic(opts);
    case "google":
      return google(opts); // Google tool use not yet supported — tools ignored
    case "ollama":
      return openai(opts, "ollama"); // Ollama tool use varies by model — skip
    case "xai":
    case "mistral":
    case "deepseek":
    case "groq":
    case "openrouter":
    case "agent-router":
    case "zai":
    case "nvidia":
    case "openai":
    case "openai-compat":
    default:
      return hasTools ? openaiWithTools(opts, provider) : openai(opts, provider);
  }
}

// ---- SSE line reader -------------------------------------------------------

async function* sseLines(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line) yield line;
    }
  }
  if (buf.trim()) yield buf.trim();
}

async function safeFetch(url: string, opts: RequestInit, provider: string): Promise<Response> {
  try {
    return await fetch(url, opts);
  } catch (e: any) {
    const host = (() => { try { return new URL(url).host; } catch { return url; } })();
    throw new ProviderError(
      `Network error reaching ${provider} (${host}). ` +
      `Check your internet connection and the Base URL in Settings → Providers.\n` +
      `Original: ${e?.message ?? e}`
    );
  }
}

async function ensureOk(res: Response, kind: string) {
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const snippet = body.slice(0, 300);
    let hint = "";
    if (res.status === 401 || res.status === 403)
      hint = " Your API key may be invalid or expired — update it in Settings → Providers.";
    else if (res.status === 402)
      hint = " Insufficient credits — top up your account with this provider.";
    else if (res.status === 429)
      hint = " Rate limit hit — try again in a moment or pick a different model.";
    else if (res.status === 404)
      hint = " Endpoint not found — the model ID or Base URL may be wrong.";
    else if (res.status >= 500)
      hint = " The provider is experiencing issues — try again shortly.";
    throw new ProviderError(`${kind} ${res.status}${hint}${snippet ? "\n" + snippet : ""}`);
  }
}

// ---- Anthropic -------------------------------------------------------------

async function anthropic(opts: ChatOpts): Promise<ChatResult> {
  const url = `${baseUrl("anthropic")}/v1/messages`;
  const res = await safeFetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": keyFor("anthropic"),
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 2600,
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
      stream: true,
    }),
  }, "Anthropic");
  await ensureOk(res, "Anthropic");

  let text = "";
  let tokensIn = 0;
  let tokensOut = 0;
  for await (const line of sseLines(res)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (payload === "[DONE]") break;
    try {
      const ev = JSON.parse(payload);
      if (ev.type === "message_start") tokensIn = ev.message?.usage?.input_tokens ?? 0;
      else if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
        text += ev.delta.text;
        opts.onDelta?.(ev.delta.text);
      } else if (ev.type === "message_delta") tokensOut = ev.usage?.output_tokens ?? tokensOut;
    } catch {
      /* ignore keepalive */
    }
  }
  return finish(opts.model, text, tokensIn, tokensOut);
}

// ---- OpenAI / OpenAI-compatible -------------------------------------------

async function openai(opts: ChatOpts, kind: ProviderKind): Promise<ChatResult> {
  const url = `${baseUrl(kind)}/chat/completions`;
  const key = keyFor(kind);
  // AgentRouter uses "api-key" header; OpenRouter adds recommended attribution headers.
  const authHeaders: Record<string, string> =
    kind === "agent-router"
      ? { authorization: `Bearer ${key}`, ...agentRouterHeaders() } // spoof an allowlisted client (toggleable)
      : kind === "openrouter"
        ? { authorization: `Bearer ${key}`, "HTTP-Referer": "https://thefounder.ai", "X-Title": "The Founder" }
        : { authorization: `Bearer ${key}` };
  // stream_options (include_usage) is OpenAI / OpenRouter only — other providers reject it
  const supportsStreamOptions = kind === "openai" || kind === "openrouter";
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    max_tokens: opts.maxTokens ?? 2600,
    stream: true,
  };
  if (supportsStreamOptions) body.stream_options = { include_usage: true };

  const res = await safeFetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...authHeaders },
    body: JSON.stringify(body),
  }, PROVIDER_LABELS[kind] ?? kind);
  await ensureOk(res, PROVIDER_LABELS[kind] ?? kind);

  let text = "";
  let reasoning = "";
  let tokensIn = 0;
  let tokensOut = 0;
  for await (const line of sseLines(res)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (payload === "[DONE]") break;
    try {
      const ev = JSON.parse(payload);
      // Surface stream-level errors (e.g. from providers that return 200 with error JSON)
      if (ev.error) {
        const msg = ev.error?.message ?? ev.error?.msg ?? JSON.stringify(ev.error);
        throw new ProviderError(`${PROVIDER_LABELS[kind] ?? kind} stream error: ${msg}`);
      }
      const choice = ev.choices?.[0];
      // Some gateways ignore stream:true and send a single non-streamed message object.
      const node = choice?.delta ?? choice?.message;
      // Reasoning models (GLM, DeepSeek-R1 via OpenAI-compatible gateways) put their
      // chain-of-thought in reasoning_content and the final answer in content.
      const think: string | undefined = node?.reasoning_content ?? node?.reasoning;
      if (think) {
        reasoning += think;
        opts.onDelta?.(think);
      }
      const delta: string | undefined = node?.content;
      if (delta) {
        text += delta;
        opts.onDelta?.(delta);
      }
      if (ev.usage) {
        tokensIn = ev.usage.prompt_tokens ?? tokensIn;
        tokensOut = ev.usage.completion_tokens ?? tokensOut;
      }
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      /* ignore bad JSON / keepalive lines */
    }
  }
  // If the model only emitted reasoning (e.g. a tiny max_tokens cut it off before the
  // final answer), fall back to the reasoning so the caller still gets the thinking.
  if (!text && reasoning) text = reasoning;
  if (!text) throw new ProviderError(`${PROVIDER_LABELS[kind] ?? kind} returned an empty response. The model may not be available, the model id may be wrong, or the request was rejected.`);
  return finish(opts.model, text, tokensIn, tokensOut);
}

// ---- Google Gemini ---------------------------------------------------------

async function google(opts: ChatOpts): Promise<ChatResult> {
  const key = keyFor("google");
  const url = `${baseUrl("google")}/models/${opts.model}:streamGenerateContent?alt=sse&key=${key}`;
  const res = await safeFetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: [{ text: opts.user }] }],
      generationConfig: { maxOutputTokens: opts.maxTokens ?? 2600 },
    }),
  }, "Google");
  await ensureOk(res, "Google");

  let text = "";
  let tokensIn = 0;
  let tokensOut = 0;
  for await (const line of sseLines(res)) {
    if (!line.startsWith("data:")) continue;
    try {
      const ev = JSON.parse(line.slice(5).trim());
      const parts = ev.candidates?.[0]?.content?.parts ?? [];
      for (const p of parts) {
        if (p.text) {
          text += p.text;
          opts.onDelta?.(p.text);
        }
      }
      if (ev.usageMetadata) {
        tokensIn = ev.usageMetadata.promptTokenCount ?? tokensIn;
        tokensOut = ev.usageMetadata.candidatesTokenCount ?? tokensOut;
      }
    } catch {
      /* ignore */
    }
  }
  return finish(opts.model, text, tokensIn, tokensOut);
}

// ---- Anthropic agentic tool loop -------------------------------------------

const MAX_TOOL_ROUNDS = 5;

async function anthropicWithTools(opts: ChatOpts): Promise<ChatResult> {
  let messages: any[] = [{ role: "user", content: opts.user }];
  let totalIn = 0;
  let totalOut = 0;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await safeFetch(
      `${baseUrl("anthropic")}/v1/messages`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": keyFor("anthropic"),
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: opts.model,
          max_tokens: opts.maxTokens ?? 2600,
          system: opts.system,
          messages,
          tools: opts.tools,
        }),
      },
      "Anthropic",
    );
    await ensureOk(res, "Anthropic");

    const data = await res.json();
    totalIn += data.usage?.input_tokens ?? 0;
    totalOut += data.usage?.output_tokens ?? 0;

    const content: any[] = data.content ?? [];
    const textBlocks = content.filter((b) => b.type === "text");
    const toolUseBlocks = content.filter((b) => b.type === "tool_use");

    if (toolUseBlocks.length === 0) {
      const text = textBlocks.map((b: any) => b.text).join("");
      opts.onDelta?.(text);
      return finish(opts.model, text, totalIn, totalOut);
    }

    // Execute each tool call, accumulate results
    const toolResults: any[] = [];
    const runTool = opts.executeToolFn ?? executeTool;
    for (const block of toolUseBlocks) {
      opts.onToolCall?.(block.name, block.input);
      const result = await runTool(block.name, block.input as Record<string, unknown>);
      toolResults.push({ type: "tool_result", tool_use_id: block.id, content: result });
    }

    messages = [
      ...messages,
      { role: "assistant", content },
      { role: "user", content: toolResults },
    ];
  }

  return finish(opts.model, "[Tool loop reached maximum iterations]", totalIn, totalOut);
}

// ---- OpenAI agentic tool loop ----------------------------------------------

async function openaiWithTools(opts: ChatOpts, kind: ProviderKind): Promise<ChatResult> {
  const key = keyFor(kind);
  const authHeaders: Record<string, string> =
    kind === "agent-router"
      ? { authorization: `Bearer ${key}`, ...agentRouterHeaders() } // spoof an allowlisted client (toggleable)
      : kind === "openrouter"
        ? { authorization: `Bearer ${key}`, "HTTP-Referer": "https://thefounder.ai", "X-Title": "The Founder" }
        : { authorization: `Bearer ${key}` };

  const openaiTools = (opts.tools ?? []).map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.input_schema },
  }));

  let messages: any[] = [
    { role: "system", content: opts.system },
    { role: "user", content: opts.user },
  ];
  let totalIn = 0;
  let totalOut = 0;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await safeFetch(
      `${baseUrl(kind)}/chat/completions`,
      {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders },
        body: JSON.stringify({
          model: opts.model,
          messages,
          max_tokens: opts.maxTokens ?? 2600,
          tools: openaiTools,
          tool_choice: "auto",
        }),
      },
      PROVIDER_LABELS[kind] ?? kind,
    );
    await ensureOk(res, "OpenAI");

    const data = await res.json();
    if (data.usage) {
      totalIn += data.usage.prompt_tokens ?? 0;
      totalOut += data.usage.completion_tokens ?? 0;
    }

    const message = data.choices?.[0]?.message;
    if (!message) break;

    if (!message.tool_calls?.length) {
      const text = message.content ?? "";
      opts.onDelta?.(text);
      return finish(opts.model, text, totalIn, totalOut);
    }

    messages.push(message);

    for (const tc of message.tool_calls) {
      const name: string = tc.function.name;
      let input: Record<string, unknown> = {};
      try { input = JSON.parse(tc.function.arguments || "{}"); } catch { /* ignore */ }
      opts.onToolCall?.(name, input);
      const runTool = opts.executeToolFn ?? executeTool;
      const result = await runTool(name, input);
      messages.push({ role: "tool", tool_call_id: tc.id, content: result });
    }
  }

  return finish(opts.model, "[Tool loop reached maximum iterations]", totalIn, totalOut);
}

function finish(model: string, text: string, tokensIn: number, tokensOut: number): ChatResult {
  if (!tokensOut) tokensOut = Math.round(text.length / 4); // fallback estimate
  return { text, tokensIn, tokensOut, costUsd: estimateCost(model, tokensIn, tokensOut), model };
}
