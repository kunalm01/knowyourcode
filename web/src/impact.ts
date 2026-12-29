// "What if I change this?": every file that imports these, directly or through others.
import type { SourceFile } from "./types";

export function affected(files: SourceFile[], paths: string[]): { path: string; steps: number }[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const seen = new Map<string, number>(paths.map((p) => [p, 0]));
  const queue = [...paths];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    for (const parent of byPath.get(at)?.imported_by ?? []) {
      if (seen.has(parent)) continue;
      seen.set(parent, seen.get(at)! + 1);
      queue.push(parent);
    }
  }
  return [...seen].filter(([, steps]) => steps > 0).map(([path, steps]) => ({ path, steps }));
}
