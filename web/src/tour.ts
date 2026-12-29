// The guided tour: the must-know parts, starting at the capital and following the roads outward.
import type { Card, Result } from "./types";

export type Stop = { path: string; card: Card };

export function tour(result: Result, capital?: string): Stop[] {
  const files = new Map(result.files.map((f) => [f.path, f]));
  const distance = new Map<string, number>();
  if (capital && files.has(capital)) {
    distance.set(capital, 0);
    const queue = [capital];
    for (let i = 0; i < queue.length; i++) {
      const f = files.get(queue[i])!;
      for (const next of [...f.imported_by, ...f.imports]) {
        if (distance.has(next) || !files.has(next)) continue;
        distance.set(next, distance.get(queue[i])! + 1);
        queue.push(next);
      }
    }
  }
  // One stop per card, at its most important file; nearer the capital comes first, then rank.
  return result.cards
    .map((card, rank) => {
      const path = [...card.paths].sort(
        (a, b) => (a === capital ? -1 : b === capital ? 1 : (files.get(b)?.score ?? 0) - (files.get(a)?.score ?? 0)),
      )[0];
      return { path, card, rank, far: distance.get(path) ?? Infinity };
    })
    .sort((a, b) => a.far - b.far || a.rank - b.rank)
    .map(({ path, card }) => ({ path, card }));
}
