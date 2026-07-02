import { Sandbox, type CommandResult } from "e2b";
import { dbo } from "../db.js";

const SANDBOX_LIFETIME_MS = 15 * 60_000;
const DEFAULT_COMMAND_TIMEOUT_MS = 120_000;
const MAX_COMMAND_TIMEOUT_MS = 10 * 60_000;
const MAX_OUTPUT_CHARS = 24_000;
const WORKSPACE_ROOT = "/home/user/workspace";

const sandboxes = new Map<string, Promise<Sandbox>>();

function requireMission(missionId?: string): string {
  if (!missionId) throw new Error("This tool requires a mission context.");
  return missionId;
}

function commandTimeout(input: Record<string, unknown>): number {
  const seconds = Number(input.timeout_seconds ?? DEFAULT_COMMAND_TIMEOUT_MS / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("timeout_seconds must be a positive number.");
  return Math.min(Math.round(seconds * 1000), MAX_COMMAND_TIMEOUT_MS);
}

function sandboxPath(value: unknown): string {
  const raw = String(value ?? WORKSPACE_ROOT).trim() || WORKSPACE_ROOT;
  const normalized = raw.startsWith("/") ? raw : `${WORKSPACE_ROOT}/${raw}`;
  if (normalized !== "/home/user" && !normalized.startsWith("/home/user/")) {
    throw new Error("Paths must stay within /home/user.");
  }
  if (normalized.split("/").includes("..")) throw new Error("Path traversal is not allowed.");
  return normalized;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

function truncate(value: string): string {
  return value.length > MAX_OUTPUT_CHARS
    ? `${value.slice(0, MAX_OUTPUT_CHARS)}\n...(truncated)`
    : value;
}

function formatCommand(result: CommandResult): string {
  const sections = [`exit_code: ${result.exitCode}`];
  if (result.stdout) sections.push(`stdout:\n${result.stdout}`);
  if (result.stderr) sections.push(`stderr:\n${result.stderr}`);
  if (result.error) sections.push(`error: ${result.error}`);
  return truncate(sections.join("\n\n"));
}

export async function getMissionSandbox(missionId?: string): Promise<Sandbox> {
  const id = requireMission(missionId);
  const apiKey = dbo.getToolKey("e2b");
  if (!apiKey) throw new Error("E2B is not configured. Add its API key in Settings -> Tools.");

  let pending = sandboxes.get(id);
  if (!pending) {
    pending = Sandbox.create({ apiKey, timeoutMs: SANDBOX_LIFETIME_MS });
    sandboxes.set(id, pending);
    pending.catch(() => sandboxes.delete(id));
  }
  return pending;
}

export async function executeSandbox(
  input: Record<string, unknown>,
  missionId?: string,
): Promise<string> {
  const command = String(input.command ?? "").trim();
  if (!command) throw new Error("command is required.");

  const sandbox = await getMissionSandbox(missionId);
  const cwd = sandboxPath(input.working_directory);
  await sandbox.commands.run(`mkdir -p ${shellQuote(cwd)}`, { timeoutMs: 10_000 });

  if (input.background === true) {
    const handle = await sandbox.commands.run(command, {
      cwd,
      background: true,
      timeoutMs: commandTimeout(input),
    });
    const exposedPort = Number(input.expose_port ?? 0);
    return JSON.stringify({
      sandbox_id: sandbox.sandboxId,
      pid: handle.pid,
      status: "running",
      working_directory: cwd,
      url: exposedPort > 0 && exposedPort <= 65_535
        ? `https://${sandbox.getHost(exposedPort)}`
        : undefined,
    }, null, 2);
  }

  const result = await sandbox.commands.run(command, { cwd, timeoutMs: commandTimeout(input) });
  return `sandbox_id: ${sandbox.sandboxId}\nworking_directory: ${cwd}\n\n${formatCommand(result)}`;
}

async function githubPullRequest(input: Record<string, unknown>): Promise<string> {
  const token = dbo.getToolKey("github-token");
  if (!token) throw new Error("GitHub is not configured. Add a token in Settings -> Tools.");
  const repository = String(input.repository ?? "").trim();
  const title = String(input.title ?? "").trim();
  const head = String(input.branch ?? "").trim();
  const base = String(input.base ?? "main").trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error("repository must use owner/name format.");
  if (!title || !head) throw new Error("title and branch are required to open a pull request.");

  const response = await fetch(`https://api.github.com/repos/${repository}/pulls`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "The-Founder-Agent/1.0",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({
      title,
      head,
      base,
      body: String(input.body ?? ""),
      draft: input.draft === true,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json() as { html_url?: string; number?: number; message?: string };
  if (!response.ok) throw new Error(`GitHub PR failed (${response.status}): ${data.message ?? "unknown error"}`);
  return JSON.stringify({ number: data.number, url: data.html_url, draft: input.draft === true }, null, 2);
}

export async function executeGitLifecycle(
  input: Record<string, unknown>,
  missionId?: string,
): Promise<string> {
  const action = String(input.action ?? "").trim();
  if (action === "open_pull_request") return githubPullRequest(input);

  const sandbox = await getMissionSandbox(missionId);
  const repoPath = sandboxPath(input.repo_path);
  const timeoutMs = commandTimeout(input);
  const opts = { timeoutMs };
  const git = sandbox.git;

  switch (action) {
    case "clone": {
      const url = String(input.repository ?? "").trim();
      if (!/^https?:\/\//.test(url) && !/^git@/.test(url)) throw new Error("repository must be an HTTPS or SSH Git URL.");
      const token = dbo.getToolKey("github-token");
      const result = await git.clone(url, {
        path: repoPath,
        branch: String(input.branch ?? "").trim() || undefined,
        depth: Number(input.depth ?? 0) || undefined,
        username: token && url.includes("github.com") ? "x-access-token" : undefined,
        password: token && url.includes("github.com") ? token : undefined,
        timeoutMs,
      });
      return formatCommand(result);
    }
    case "init":
      return formatCommand(await git.init(repoPath, { initialBranch: String(input.branch ?? "main"), ...opts }));
    case "status":
      return JSON.stringify(await git.status(repoPath, opts), null, 2);
    case "branches":
      return JSON.stringify(await git.branches(repoPath, opts), null, 2);
    case "create_branch":
      return formatCommand(await git.createBranch(repoPath, String(input.branch ?? ""), opts));
    case "checkout":
      return formatCommand(await git.checkoutBranch(repoPath, String(input.branch ?? ""), opts));
    case "add": {
      const parsedFiles = typeof input.files === "string"
        ? input.files.split(",").map((file) => file.trim()).filter(Boolean)
        : [];
      const files = parsedFiles.length ? parsedFiles : undefined;
      return formatCommand(await git.add(repoPath, { files, all: !files, ...opts }));
    }
    case "commit": {
      const message = String(input.message ?? "").trim();
      if (!message) throw new Error("message is required for commit.");
      return formatCommand(await git.commit(repoPath, message, {
        authorName: String(input.author_name ?? "Founder Agent"),
        authorEmail: String(input.author_email ?? "agents@thefounder.local"),
        ...opts,
      }));
    }
    case "pull":
      return formatCommand(await git.pull(repoPath, {
        remote: String(input.remote ?? "origin"),
        branch: String(input.branch ?? "").trim() || undefined,
        ...opts,
      }));
    case "push": {
      const token = dbo.getToolKey("github-token");
      return formatCommand(await git.push(repoPath, {
        remote: String(input.remote ?? "origin"),
        branch: String(input.branch ?? "").trim() || undefined,
        setUpstream: input.set_upstream !== false,
        username: token ? "x-access-token" : undefined,
        password: token,
        ...opts,
      }));
    }
    case "diff":
    case "log":
    case "create_patch":
    case "run_tests": {
      const command = action === "diff"
        ? `git -C ${shellQuote(repoPath)} diff --no-ext-diff ${shellQuote(String(input.base ?? "HEAD"))}`
        : action === "log"
          ? `git -C ${shellQuote(repoPath)} log --oneline --decorate -n ${Math.min(Number(input.limit ?? 20), 100)}`
          : action === "create_patch"
            ? `git -C ${shellQuote(repoPath)} diff --binary ${shellQuote(String(input.base ?? "HEAD"))}`
            : String(input.command ?? "").trim();
      if (!command) throw new Error("command is required for run_tests.");
      return formatCommand(await sandbox.commands.run(command, { cwd: repoPath, timeoutMs }));
    }
    default:
      throw new Error("Unsupported action. Use clone, init, status, branches, create_branch, checkout, add, commit, pull, push, diff, log, create_patch, run_tests, or open_pull_request.");
  }
}
