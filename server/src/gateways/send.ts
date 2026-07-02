import { dbo } from "../db.js";

// Real outbound adapters. Each reads the gateway's stored secrets + config and calls the
// platform's live API. No mocks — a failed call surfaces the platform's actual error. The
// platforms here are all simple token+HTTP APIs; OAuth-based ones (Google/Microsoft/Apple/
// WeChat) and SMTP email are still pending and marked non-functional in the catalog.

export interface SendResult {
  ok: boolean;
  error?: string;
  detail?: string;
}

export const FUNCTIONAL = new Set(["telegram", "slack", "discord", "sms", "home-assistant"]);

export async function sendMessage(platform: string, text: string): Promise<SendResult> {
  const secret = dbo.getGatewaySecret(platform);
  const gw = dbo.getGateway(platform);
  const cfg = gw?.config ?? {};
  try {
    switch (platform) {
      case "telegram":
        return await telegram(secret.botToken, cfg.chatId, text);
      case "slack":
        return await slack(secret.botToken, cfg.channel, text);
      case "discord":
        return await discord(secret.botToken, cfg.channelId, text);
      case "sms":
        return await twilio(secret.sid, secret.token, cfg.from, cfg.to, text);
      case "home-assistant":
        return await homeAssistant(cfg.baseUrl, secret.token, text);
      default:
        return { ok: false, error: `No outbound adapter for ${platform} yet.` };
    }
  } catch (err: any) {
    return { ok: false, error: String(err?.message ?? err) };
  }
}

async function asResult(res: Response): Promise<SendResult> {
  const body = await res.text().catch(() => "");
  if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${body.slice(0, 200)}` };
  return { ok: true, detail: body.slice(0, 120) };
}

async function telegram(token?: string, chatId?: string, text?: string): Promise<SendResult> {
  if (!token || !chatId) return { ok: false, error: "Telegram needs a bot token and chat ID." };
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
  return asResult(res);
}

async function slack(token?: string, channel?: string, text?: string): Promise<SendResult> {
  if (!token || !channel) return { ok: false, error: "Slack needs a bot token and channel." };
  const res = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ channel, text }),
  });
  const json = (await res.json().catch(() => ({}))) as any;
  if (!json.ok) return { ok: false, error: json.error ?? `HTTP ${res.status}` };
  return { ok: true };
}

async function discord(token?: string, channelId?: string, text?: string): Promise<SendResult> {
  if (!token || !channelId) return { ok: false, error: "Discord needs a bot token and channel ID." };
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bot ${token}` },
    body: JSON.stringify({ content: text }),
  });
  return asResult(res);
}

async function twilio(
  sid?: string,
  token?: string,
  from?: string,
  to?: string,
  text?: string,
): Promise<SendResult> {
  if (!sid || !token || !from || !to) return { ok: false, error: "SMS needs SID, token, from and to numbers." };
  const body = new URLSearchParams({ From: from, To: to, Body: text ?? "" });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
    },
    body,
  });
  return asResult(res);
}

async function homeAssistant(baseUrl?: string, token?: string, text?: string): Promise<SendResult> {
  if (!baseUrl || !token) return { ok: false, error: "Home Assistant needs a base URL and token." };
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/services/notify/notify`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ message: text }),
  });
  return asResult(res);
}

/** Best-effort fan-out to every connected, functional gateway (e.g. on mission completion). */
export async function broadcast(text: string): Promise<void> {
  const targets = dbo.listGateways().filter((g) => g.status === "connected" && FUNCTIONAL.has(g.platform));
  await Promise.all(
    targets.map((g) => sendMessage(g.platform, text).catch(() => undefined)),
  );
}
