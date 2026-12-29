// Small, progressive motion helpers. Without browser support, or with reduced motion, changes are simply instant.
import { flushSync } from "react-dom";

const calm = () => typeof matchMedia === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches;

type Doc = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void>; ready: Promise<void> } };

/** Cross-fade and morph from the old screen to the new one (View Transitions API). */
export function transition(update: () => void, kind?: string): void {
  const doc = document as Doc;
  if (!doc.startViewTransition || calm() || document.hidden) return update();
  if (kind) document.documentElement.dataset.transition = kind;
  const run = doc.startViewTransition(() => flushSync(update));
  run.ready.catch(() => {}); // skipped transitions still apply the update
  run.finished.finally(() => delete document.documentElement.dataset.transition);
}

/** One listener for the whole page: lets hovered panels light up where the pointer is. */
export function followPointer(): void {
  if (calm()) return;
  addEventListener(
    "pointermove",
    (e) => {
      const card = (e.target as Element).closest?.<HTMLElement>(".item, .facts > div, .finding, .tally div");
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - box.left}px`);
      card.style.setProperty("--my", `${e.clientY - box.top}px`);
    },
    { passive: true },
  );
}
