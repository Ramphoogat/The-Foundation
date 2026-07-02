import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { config } from "../config.js";
import { dbo } from "../db.js";
import { getSettings } from "../settings.js";

interface BrowserSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  refs: Map<number, string>;
}

const sessions = new Map<string, Promise<BrowserSession>>();
const MAX_OBSERVATION = 18_000;

function requireMission(missionId?: string): string {
  if (!missionId) throw new Error("browser_control requires a mission context.");
  return missionId;
}

function missionDirectory(missionId: string): string {
  return path.join(config.dataDir, "missions", missionId, "workspace");
}

function allowedHosts(): string[] {
  return (getSettings().browserAllowedHosts ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

function isAllowedRequest(rawUrl: string): boolean {
  if (/^(about:|data:|blob:)/.test(rawUrl)) return true;
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    const hostname = url.hostname.toLowerCase();
    return allowedHosts().some((host) => hostname === host || hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

function assertAllowedUrl(rawUrl: string): void {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new Error("url must be a valid absolute HTTP(S) URL."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP(S) navigation is allowed.");
  const allowed = allowedHosts();
  if (!allowed.length) throw new Error("No browser hosts are allowlisted. Configure them in Settings -> Tools.");
  const hostname = url.hostname.toLowerCase();
  if (!isAllowedRequest(rawUrl)) {
    throw new Error(`Host ${hostname} is not in the browser allowlist.`);
  }
}

async function createSession(missionId: string): Promise<BrowserSession> {
  const base = missionDirectory(missionId);
  const downloadsPath = path.join(base, "downloads");
  await mkdir(downloadsPath, { recursive: true });

  let storageState: any;
  const missionStatePath = path.join(base, ".browser-storage-state.json");
  try {
    storageState = JSON.parse(await readFile(missionStatePath, "utf8"));
  } catch {
    const configured = dbo.getToolKey("browser-storage-state");
    if (configured) {
      try { storageState = JSON.parse(configured); }
      catch { throw new Error("The saved browser storage state is not valid JSON."); }
    }
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    acceptDownloads: true,
    storageState,
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  await context.route("**/*", async (route) => {
    if (isAllowedRequest(route.request().url())) await route.continue();
    else await route.abort("blockedbyclient");
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  return { browser, context, page, refs: new Map() };
}

async function getSession(missionId?: string): Promise<{ id: string; session: BrowserSession }> {
  const id = requireMission(missionId);
  let pending = sessions.get(id);
  if (!pending) {
    pending = createSession(id);
    sessions.set(id, pending);
    pending.catch(() => sessions.delete(id));
  }
  return { id, session: await pending };
}

async function persistState(id: string, session: BrowserSession): Promise<void> {
  const state = await session.context.storageState();
  await mkdir(missionDirectory(id), { recursive: true });
  await writeFile(
    path.join(missionDirectory(id), ".browser-storage-state.json"),
    JSON.stringify(state),
    "utf8",
  );
}

function targetSelector(session: BrowserSession, input: Record<string, unknown>): string {
  const ref = Number(input.ref ?? 0);
  const selector = ref ? session.refs.get(ref) : String(input.selector ?? "").trim();
  if (!selector) throw new Error("Provide a valid ref from observe or a selector.");
  return selector;
}

async function observe(session: BrowserSession): Promise<string> {
  const page = session.page;
  const items = await page.locator("a,button,input,textarea,select,[role=button],[role=link],[tabindex]").evaluateAll((nodes) => {
    const cssPath = (node: Element): string => {
      if (node.id) return `#${CSS.escape(node.id)}`;
      const parts: string[] = [];
      let current: Element | null = node;
      while (current && current !== document.body) {
        const tag = current.tagName.toLowerCase();
        const siblings = current.parentElement
          ? Array.from(current.parentElement.children).filter((child) => child.tagName === current!.tagName)
          : [];
        const index = siblings.indexOf(current) + 1;
        parts.unshift(`${tag}:nth-of-type(${Math.max(index, 1)})`);
        current = current.parentElement;
      }
      return `body > ${parts.join(" > ")}`;
    };
    return nodes.slice(0, 120).map((node) => {
      const element = node as HTMLElement;
      const input = node as HTMLInputElement;
      return {
        selector: cssPath(node),
        tag: node.tagName.toLowerCase(),
        type: input.type || undefined,
        text: (element.innerText || input.value || "").trim().replace(/\s+/g, " ").slice(0, 160),
        aria: node.getAttribute("aria-label") ?? undefined,
        placeholder: input.placeholder || undefined,
        disabled: input.disabled || undefined,
      };
    });
  });

  session.refs.clear();
  const interactive = items.map((item, index) => {
    const ref = index + 1;
    session.refs.set(ref, item.selector);
    const label = item.aria || item.text || item.placeholder || item.type || item.tag;
    return `[${ref}] ${item.tag}${item.type ? ` type=${item.type}` : ""}${item.disabled ? " disabled" : ""} :: ${label}`;
  }).join("\n");
  const body = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 8_000);
  return [`url: ${page.url()}`, `title: ${await page.title()}`, `interactive elements:\n${interactive || "(none)"}`, `page text:\n${body || "(empty)"}`]
    .join("\n\n")
    .slice(0, MAX_OBSERVATION);
}

export async function executeBrowserControl(input: Record<string, unknown>, missionId?: string): Promise<string> {
  const action = String(input.action ?? "observe").trim();
  const { id, session } = await getSession(missionId);
  const { page } = session;
  let result = "";

  switch (action) {
    case "navigate": {
      const url = String(input.url ?? "").trim();
      assertAllowedUrl(url);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      assertAllowedUrl(page.url());
      break;
    }
    case "observe":
      return observe(session);
    case "click": {
      const locator = page.locator(targetSelector(session, input)).first();
      if (input.download === true) {
        const download = await Promise.all([page.waitForEvent("download"), locator.click()]).then(([item]) => item);
        const filename = download.suggestedFilename().replace(/[^\w.-]+/g, "_");
        const target = path.join(missionDirectory(id), "downloads", filename);
        await download.saveAs(target);
        result = `Downloaded to downloads/${filename}`;
      } else {
        await locator.click();
      }
      break;
    }
    case "fill":
      await page.locator(targetSelector(session, input)).first().fill(String(input.value ?? ""));
      break;
    case "press":
      await page.locator(targetSelector(session, input)).first().press(String(input.key ?? "Enter"));
      break;
    case "select":
      await page.locator(targetSelector(session, input)).first().selectOption(String(input.value ?? ""));
      break;
    case "hover":
      await page.locator(targetSelector(session, input)).first().hover();
      break;
    case "wait":
      await page.waitForTimeout(Math.min(Math.max(Number(input.milliseconds ?? 1_000), 0), 30_000));
      break;
    case "screenshot": {
      const dir = path.join(missionDirectory(id), "screenshots");
      await mkdir(dir, { recursive: true });
      const filename = `browser-${Date.now()}.png`;
      await page.screenshot({ path: path.join(dir, filename), fullPage: input.full_page === true });
      result = `Screenshot saved to screenshots/${filename}`;
      break;
    }
    case "close":
      await persistState(id, session);
      await session.browser.close();
      sessions.delete(id);
      return "Browser session closed; authenticated storage state was saved for this mission.";
    default:
      throw new Error("Unsupported action. Use navigate, observe, click, fill, press, select, hover, wait, screenshot, or close.");
  }

  await persistState(id, session);
  const observation = await observe(session);
  return result ? `${result}\n\n${observation}` : observation;
}
