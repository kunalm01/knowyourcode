import type { RepoRef } from "./types";

const NAME = /^[A-Za-z0-9_.-]+$/;

/** Accepts only https://github.com/{owner}/{repo} (scheme optional) and returns the canonical URL. */
export function parseRepoUrl(input: string): string | null {
  const m = input.trim().match(/^(?:https:\/\/)?(?:www\.)?github\.com\/([^/?#\s]+)\/([^/?#\s]+?)(?:\.git)?\/?$/i);
  if (!m) return null;
  const [, owner, repo] = m;
  if (!isName(owner) || !isName(repo)) return null;
  return `https://github.com/${owner}/${repo}`;
}

const isName = (s: string) => NAME.test(s) && s !== "." && s !== "..";

export const isRef = (r: RepoRef) => isName(r.owner) && isName(r.repo) && /^[A-Fa-f0-9]{7,64}$/.test(r.sha);

/** Paths come from the API and from models, so reject anything that could leave the repo at this commit. */
export function isSafePath(path: string): boolean {
  return path.length > 0 && !path.includes("\\") && path.split("/").every((p) => p !== "" && p !== "." && p !== "..");
}

export function rawUrl(ref: RepoRef, path: string): string {
  if (!isRef(ref) || !isSafePath(path)) throw new Error("Invalid file path");
  return `https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/${ref.sha}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

const cache = new Map<string, Promise<string[]>>();

export function fetchLines(ref: RepoRef, path: string): Promise<string[]> {
  let url: string;
  try {
    url = rawUrl(ref, path);
  } catch (e) {
    return Promise.reject(e);
  }
  let hit = cache.get(url);
  if (!hit) {
    hit = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`GitHub returned ${res.status} for ${path}`);
      const lines = (await res.text()).split(/\r?\n/);
      if (lines.at(-1) === "") lines.pop();
      return lines;
    });
    hit.catch(() => cache.delete(url));
    cache.set(url, hit);
  }
  return hit;
}
