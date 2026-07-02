import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Load .env from repo root (two levels up from server/src)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");
dotenv.config({ path: path.join(repoRoot, ".env") });

export const config = {
  repoRoot,
  port: Number(process.env.PORT ?? 8787),
  apiKey: process.env.ANTHROPIC_API_KEY?.trim() || "",
  model: process.env.FOUNDER_MODEL?.trim() || "claude-opus-4-8",
  fastModel: process.env.FOUNDER_FAST_MODEL?.trim() || "claude-haiku-4-5-20251001",
  missionBudgetUsd: Number(process.env.FOUNDER_MISSION_BUDGET_USD ?? 5),
  agentsDir: path.resolve(
    repoRoot,
    process.env.AGENTS_DIR?.trim() || "_vendor_agency-agents",
  ),
  dataDir: path.join(repoRoot, "data"),
};
