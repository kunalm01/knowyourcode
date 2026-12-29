// One shared wait after any costly button. The end time is in localStorage so a refresh does not reset it;
// the server keeps its own and answers 429, which also ends up here.
import { useSyncExternalStore } from "react";

export const COOLDOWN = 10;
const STORAGE = "kyc:cooldown";
let memory = 0;

function until(): number {
  try {
    return Math.max(memory, Number(localStorage.getItem(STORAGE)) || 0);
  } catch {
    return memory;
  }
}

export const remaining = () => Math.max(0, Math.ceil((until() - Date.now()) / 1000));

/** Only ever lengthens the wait. */
export function startCooldown(seconds: number): void {
  memory = Math.max(until(), Date.now() + Math.min(seconds, 600) * 1000);
  try {
    localStorage.setItem(STORAGE, String(memory));
  } catch {
    /* storage blocked: memory only */
  }
}

/** True if the press may go ahead, and starts the wait. */
export function press(): boolean {
  if (remaining() > 0) return false;
  startCooldown(COOLDOWN);
  return true;
}

export function useCooldown(): number {
  return useSyncExternalStore(
    (update) => {
      const timer = setInterval(update, 250);
      return () => clearInterval(timer);
    },
    remaining,
    () => 0,
  );
}
