import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { getMissionSandbox } from "./advanced.js";

const DISPLAY = ":99";
const bootstrapped = new Set<string>();

function requireMission(missionId?: string): string {
  if (!missionId) throw new Error("desktop_control requires a mission context.");
  return missionId;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

function coordinate(value: unknown, name: string): number {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 4_096) throw new Error(`${name} must be between 0 and 4096.`);
  return parsed;
}

async function bootstrap(missionId: string): Promise<void> {
  if (bootstrapped.has(missionId)) return;
  const sandbox = await getMissionSandbox(missionId);
  await sandbox.commands.run(
    "command -v Xvfb >/dev/null || (sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq xvfb xdotool scrot tesseract-ocr openbox); " +
    "pgrep -f 'Xvfb :99' >/dev/null || (nohup Xvfb :99 -screen 0 1440x1000x24 >/tmp/xvfb.log 2>&1 &); " +
    "sleep 1; DISPLAY=:99 pgrep -x openbox >/dev/null || (DISPLAY=:99 nohup openbox >/tmp/openbox.log 2>&1 &)",
    { timeoutMs: 10 * 60_000 },
  );
  bootstrapped.add(missionId);
}

async function observation(missionId: string): Promise<string> {
  const sandbox = await getMissionSandbox(missionId);
  const remotePath = `/tmp/founder-desktop-${Date.now()}.png`;
  const result = await sandbox.commands.run(
    `DISPLAY=${DISPLAY} scrot ${shellQuote(remotePath)} && ` +
    `echo 'WINDOWS:' && DISPLAY=${DISPLAY} xdotool search --onlyvisible --name . getwindowname %@ 2>/dev/null | head -40; ` +
    `echo 'OCR [x,y,width,height] text:' && tesseract ${shellQuote(remotePath)} stdout tsv 2>/dev/null | ` +
    "awk -F '\\t' 'NR>1 && $12 != \"\" && $11+0 >= 35 {print \"[\"$7\",\"$8\",\"$9\",\"$10\"] \"$12}' | head -250",
    { timeoutMs: 60_000 },
  );
  const bytes = await sandbox.files.read(remotePath, { format: "bytes" });
  const dir = path.join(config.dataDir, "missions", missionId, "workspace", "screenshots");
  await mkdir(dir, { recursive: true });
  const filename = `desktop-${Date.now()}.png`;
  await writeFile(path.join(dir, filename), bytes);
  return `Screenshot saved to screenshots/${filename}\n\n${result.stdout.slice(0, 18_000)}`;
}

export async function executeDesktopControl(input: Record<string, unknown>, missionId?: string): Promise<string> {
  const id = requireMission(missionId);
  await bootstrap(id);
  const sandbox = await getMissionSandbox(id);
  const action = String(input.action ?? "observe").trim();

  switch (action) {
    case "observe":
      return observation(id);
    case "launch": {
      const command = String(input.command ?? "").trim();
      if (!command) throw new Error("command is required for launch.");
      await sandbox.commands.run(`DISPLAY=${DISPLAY} nohup sh -lc ${shellQuote(command)} >/tmp/gui-app.log 2>&1 &`, { timeoutMs: 10_000 });
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      break;
    }
    case "click":
      await sandbox.commands.run(`DISPLAY=${DISPLAY} xdotool mousemove ${coordinate(input.x, "x")} ${coordinate(input.y, "y")} click ${input.double === true ? "--repeat 2 --delay 100 " : ""}1`);
      break;
    case "type":
      await sandbox.commands.run(`DISPLAY=${DISPLAY} xdotool type --clearmodifiers --delay 12 -- ${shellQuote(String(input.text ?? ""))}`);
      break;
    case "key": {
      const key = String(input.key ?? "").trim();
      if (!/^[\w+.-]+$/.test(key)) throw new Error("key contains unsupported characters.");
      await sandbox.commands.run(`DISPLAY=${DISPLAY} xdotool key --clearmodifiers ${shellQuote(key)}`);
      break;
    }
    case "scroll": {
      const amount = Math.max(-20, Math.min(20, Math.round(Number(input.amount ?? -3))));
      const button = amount < 0 ? 5 : 4;
      await sandbox.commands.run(`DISPLAY=${DISPLAY} xdotool click --repeat ${Math.max(Math.abs(amount), 1)} --delay 80 ${button}`);
      break;
    }
    case "wait":
      await new Promise((resolve) => setTimeout(resolve, Math.min(Math.max(Number(input.milliseconds ?? 1_000), 0), 30_000)));
      break;
    default:
      throw new Error("Unsupported action. Use observe, launch, click, type, key, scroll, or wait.");
  }
  return observation(id);
}
