// The code as a structure: each file rests on the files it imports. Bedrock imports nothing.
import type { SourceFile } from "./types";

export function strata(files: SourceFile[], limit = 60): SourceFile[][] {
  const code = files.filter((f) => !f.is_test && !(f.path.endsWith("__init__.py") && f.lines < 30));
  const byPath = new Map(code.map((f) => [f.path, f]));
  const level = new Map<string, number>();
  const busy = new Set<string>();
  const height = (path: string): number => {
    const known = level.get(path);
    if (known !== undefined) return known;
    busy.add(path); // a file already on the way down closes a cycle: ignore that edge
    let h = 0;
    for (const below of byPath.get(path)!.imports)
      if (byPath.has(below) && !busy.has(below)) h = Math.max(h, height(below) + 1);
    busy.delete(path);
    level.set(path, h);
    return h;
  };
  code.forEach((f) => height(f.path));
  const shown = [...code].sort((a, b) => b.score - a.score || b.imported_by.length - a.imported_by.length).slice(0, limit);
  const rows: SourceFile[][] = [];
  for (const f of shown) (rows[level.get(f.path)!] ??= []).push(f);
  // Top of the pile first, bedrock last; empty levels close up.
  return rows.filter(Boolean).reverse().map((row) => row.sort((a, b) => b.imported_by.length - a.imported_by.length));
}
