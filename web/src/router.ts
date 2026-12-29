import { useSyncExternalStore } from "react";
import { transition } from "./motion";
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
      const change = () => transition(l);
      addEventListener("hashchange", change);
      return () => removeEventListener("hashchange", change);
    },
    () => location.hash,
    () => "",
  );
  return parseHash(hash);
}
