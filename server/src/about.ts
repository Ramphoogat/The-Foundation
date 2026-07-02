import type { AboutInfo, GitHubContributor, GitHubProjectStats } from "@founder/shared";
import { dbo } from "./db.js";

const DEFAULT_REPOSITORY = "msitarzewski/agency-agents";
const CACHE_TTL_MS = 10 * 60 * 1000;

const releases: AboutInfo["releases"] = [
  {
    version: "1.1.0",
    title: "Creator & release transparency",
    releasedAt: "June 27, 2026",
    current: true,
    changes: [
      "Added the About ME settings tab with creator attribution and project credits.",
      "Added live GitHub stars, forks, issues, and contributor activity.",
      "Introduced a read-only developer changelog that is independent from user snapshots.",
      "Repaired the Marketplace comments panel across desktop and mobile layouts.",
    ],
  },
  {
    version: "1.0.0",
    title: "Workspace versioning",
    releasedAt: "June 2026",
    changes: [
      "Added full-workspace snapshots with restore, soft delete, health diagnostics, and an active-version chip.",
      "Added multi-user PIN authentication with admin and member roles.",
      "Expanded model routing to 12 providers and custom OpenAI-compatible endpoints.",
      "Added the visual Swarm workflow canvas and multi-model Fusion mode.",
      "Improved notification deduplication and session behavior.",
    ],
  },
  {
    version: "0.9.0",
    title: "Connected agency",
    releasedAt: "2026",
    changes: [
      "Added Skills, durable Memory, Gateways, research, debate, and agent tool controls.",
      "Added live mission graphs, Kanban tracking, deliverables, approvals, and budget telemetry.",
      "Expanded the specialist roster to more than 200 agents across 16 divisions.",
    ],
  },
  {
    version: "0.1.0",
    title: "The Foundation",
    releasedAt: "Initial build",
    changes: [
      "Created the mission planner, Chief of Staff orchestration loop, and dependency-aware executor.",
      "Established the Foundation command-deck interface and JSON-backed workspace.",
      "Added bring-your-own-key model routing with live streamed execution.",
    ],
  },
];

let githubCache: GitHubProjectStats | null = null;
let githubCacheKey = "";

function repositoryConfig() {
  const configured = process.env.FOUNDER_GITHUB_REPO?.trim();
  return {
    repository: configured || DEFAULT_REPOSITORY,
    relationship: configured
      ? "The Founder project repository"
      : "Open-source specialist roster used by The Founder",
  };
}

async function githubRequest<T>(path: string): Promise<T> {
  const token = dbo.getToolKey("github-token");
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "the-founder-about",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub returned ${response.status}`);
  }
  return response.json() as Promise<T>;
}

async function githubStats(): Promise<GitHubProjectStats> {
  const { repository, relationship } = repositoryConfig();
  if (
    githubCache &&
    githubCacheKey === repository &&
    Date.now() - githubCache.fetchedAt < CACHE_TTL_MS
  ) {
    return githubCache;
  }

  const [repo, contributors] = await Promise.all([
    githubRequest<{
      html_url: string;
      stargazers_count: number;
      forks_count: number;
      open_issues_count: number;
    }>(`/repos/${repository}`),
    githubRequest<Array<{
      login?: string;
      avatar_url?: string;
      html_url?: string;
      contributions?: number;
    }>>(`/repos/${repository}/contributors?per_page=12&anon=1`),
  ]);

  githubCache = {
    repository,
    repositoryUrl: repo.html_url,
    relationship,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    openIssues: repo.open_issues_count,
    contributors: contributors
      .filter((item) => item.login && item.avatar_url && item.html_url)
      .map((item): GitHubContributor => ({
        login: item.login!,
        avatarUrl: item.avatar_url!,
        profileUrl: item.html_url!,
        contributions: item.contributions ?? 0,
      })),
    fetchedAt: Date.now(),
  };
  githubCacheKey = repository;
  return githubCache;
}

export async function getAboutInfo(): Promise<AboutInfo> {
  const base: Omit<AboutInfo, "github"> = {
    productName: "The Founder",
    creator: {
      name: "Ram Phoogat",
      role: "Creator & Lead Developer",
      copyright: "© 2026 Ram Phoogat",
    },
    currentVersion: releases.find((release) => release.current)?.version ?? releases[0].version,
    summary: "A command center where more than 200 specialist AI agents work together to turn an outcome into a finished deliverable.",
    releases,
  };

  try {
    return { ...base, github: await githubStats() };
  } catch (error) {
    return {
      ...base,
      github: null,
      githubError: error instanceof Error ? error.message : "GitHub data is unavailable",
    };
  }
}
