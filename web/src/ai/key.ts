// The user's own AI key. Held in memory; written to localStorage only if they ask.
// It is never sent to our API, never put in a URL and never logged.
import { useSyncExternalStore } from "react";

export const PROVIDERS = {
  gemini: { label: "Google Gemini", models: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-pro-preview"] },
  anthropic: { label: "Anthropic", models: ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"] },
  openai: { label: "OpenAI", models: ["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol", "gpt-6.3-astra"] },
} as const;
export type Provider = keyof typeof PROVIDERS;
export type AiKey = { provider: Provider; model: string; key: string; remember: boolean };

const STORAGE = "kyc:aikey";
const listeners = new Set<() => void>();

function stored(): AiKey | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE) ?? "null");
    return v && v.provider in PROVIDERS && typeof v.key === "string" && typeof v.model === "string" ? v : null;
  } catch {
    return null;
  }
}

let current: AiKey | null | undefined;

export function getKey(): AiKey | null {
  if (current === undefined) current = stored();
  return current;
}

export function saveKey(next: AiKey | null): void {
  current = next;
  try {
    if (next?.remember) localStorage.setItem(STORAGE, JSON.stringify(next));
    else localStorage.removeItem(STORAGE);
  } catch {
    /* storage blocked: memory only */
  }
  listeners.forEach((l) => l());
}

export function useKey(): AiKey | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getKey,
    () => null,
  );
}
