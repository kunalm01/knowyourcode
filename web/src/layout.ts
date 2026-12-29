// Layered map layout: importers above what they import, so nobody has to drag boxes around.
export const NODE_W = 180;
const GAP_X = 28;
const GAP_Y = 90;
const WRAP_GAP = 24;
const NODE_H = 56;

export function layout(ids: string[], edges: { from: string; to: string }[], perRow = 4): Map<string, { x: number; y: number }> {
  const known = new Set(ids);
  const out = new Map(ids.map((id) => [id, [] as string[]]));
  for (const e of edges) if (known.has(e.from) && known.has(e.to) && e.from !== e.to) out.get(e.from)!.push(e.to);

  // Drop edges that close a cycle, then give each node its longest distance from a root.
  const state = new Map<string, 1 | 2>();
  const order: string[] = [];
  const forward = new Map(ids.map((id) => [id, [] as string[]]));
  const visit = (id: string) => {
    state.set(id, 1);
    for (const next of out.get(id)!) {
      if (state.get(next) === 1) continue;
      forward.get(id)!.push(next);
      if (!state.has(next)) visit(next);
    }
    state.set(id, 2);
    order.unshift(id);
  };
  const incoming = new Set([...out.values()].flat());
  [...ids].sort((a, b) => Number(incoming.has(a)) - Number(incoming.has(b))).forEach((id) => state.has(id) || visit(id));

  const depth = new Map(ids.map((id) => [id, 0]));
  for (const id of order) for (const next of forward.get(id)!) depth.set(next, Math.max(depth.get(next)!, depth.get(id)! + 1));

  const layers: string[][] = [];
  for (const id of ids) (layers[depth.get(id)!] ??= []).push(id);

  const pos = new Map<string, { x: number; y: number }>();
  const column = new Map<string, number>();
  let y = 0;
  for (const layer of layers) {
    if (!layer) continue;
    // Order each layer by where its importers sit, to reduce crossed lines.
    const centre = (id: string) => {
      const parents = [...column].filter(([p]) => forward.get(p)!.includes(id)).map(([, x]) => x);
      return parents.length ? parents.reduce((a, b) => a + b, 0) / parents.length : 0;
    };
    const sorted = layer.map((id) => ({ id, c: centre(id) })).sort((a, b) => a.c - b.c);
    for (let i = 0; i < sorted.length; i += perRow) {
      const row = sorted.slice(i, i + perRow);
      row.forEach(({ id }, j) => {
        const x = (j - (row.length - 1) / 2) * (NODE_W + GAP_X);
        pos.set(id, { x, y });
        column.set(id, x);
      });
      y += NODE_H + (i + perRow < sorted.length ? WRAP_GAP : GAP_Y);
    }
  }
  return pos;
}
