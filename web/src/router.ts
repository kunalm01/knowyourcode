import { useSyncExternalStore } from "react";
import type { RepoRef } from "./types";

export const enc = encodeURIComponent;
export const resultHref = (r: RepoRef, ...rest: string[]) => ["#/r", r.owner, r.repo, r.sha, ...rest.map(enc)].join("/");

export function parseHash(hash: string): string[] {
  return hash
    .replace(/^#\/?/, "")
    .split("/")
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
}

export function useRoute(): string[] {
  const hash = useSyncExternalStore(
    (l) => {
      addEventListener("hashchange", l);
      return () => removeEventListener("hashchange", l);
    },
    () => location.hash,
    () => "",
  );
  return parseHash(hash);
}
