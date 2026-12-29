// A fix prompt is written only when the user clicks, then kept so it is not paid for twice.
import { getFixPrompt } from "../api";
import { isSafePath } from "../github";
import type { Finding, RepoRef } from "../types";
import type { AiKey } from "./key";
import { fixPrompt, loadExcerpts, SYSTEM, toFixPrompt } from "./prompt";
import { complete } from "./providers";
import { isSensitiveFile } from "./redact";

export type FixPrompt = { prompt: string; source: "ai" | "template"; own: boolean };

const located = (f: Finding) => f.type !== "secret" && f.type !== "vulnerable_dependency";
/** Secrets and vulnerable packages on their own never go to a model: they only have the template. */
export const canWrite = (findings: Finding[]) => findings.some(located);

const RANK = { high: 0, medium: 1, low: 2 };
const memory = new Map<string, FixPrompt>();
const id = (r: RepoRef, findings: Finding[], all: boolean) =>
  `kyc:fix:${r.owner}/${r.repo}/${r.sha}/${all ? "all" : `one/${findings[0].id}`}`;

export function savedFix(repo: RepoRef, findings: Finding[], all = false): FixPrompt | undefined {
  const hit = memory.get(id(repo, findings, all));
  if (hit) return hit;
  try {
    const saved = localStorage.getItem(id(repo, findings, all));
    if (!saved) return undefined;
    const value = JSON.parse(saved) as FixPrompt;
    return typeof value?.prompt === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

export async function writeFix(repo: RepoRef, findings: Finding[], key: AiKey | null, all = false): Promise<FixPrompt> {
  if (!canWrite(findings)) throw new Error("This kind of finding only has the template.");
  let out: FixPrompt;
  if (key) {
    const sorted = [...findings].sort((a, b) => RANK[a.severity] - RANK[b.severity]).slice(0, 30);
    const paths = [...new Set(sorted.filter(located).flatMap((f) => f.paths))]
      .filter((p) => isSafePath(p) && !isSensitiveFile(p))
      .slice(0, 8);
    const excerpts = paths.length ? await loadExcerpts(repo, paths) : [];
    out = { prompt: toFixPrompt(await complete(key, SYSTEM, fixPrompt(sorted, excerpts))), source: "ai", own: true };
  } else out = { ...(await getFixPrompt(repo, all ? undefined : findings[0].id)), own: false };
  try {
    localStorage.setItem(id(repo, findings, all), JSON.stringify(out));
  } catch {
    /* storage blocked: kept until the page reloads */
  }
  memory.set(id(repo, findings, all), out);
  return out;
}
