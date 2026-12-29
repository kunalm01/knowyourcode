// "Got it" marks, per repo and card, kept in this browser only.
import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const storageKey = (repo: string) => `kyc:got:${repo}`;

function read(repo: string): string {
  try {
    return localStorage.getItem(storageKey(repo)) ?? "[]";
  } catch {
    return "[]";
  }
}

export function gotIt(repo: string): Set<string> {
  try {
    const list = JSON.parse(read(repo));
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

export function setGotIt(repo: string, cardId: string, value: boolean): void {
  const set = gotIt(repo);
  if (value) set.add(cardId);
  else set.delete(cardId);
  try {
    localStorage.setItem(storageKey(repo), JSON.stringify([...set]));
  } catch {
    /* storage blocked: the mark is simply not remembered */
  }
  listeners.forEach((l) => l());
}

export function useGotIt(repo: string): Set<string> {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => read(repo),
    () => "[]",
  );
  return gotIt(repo);
}
