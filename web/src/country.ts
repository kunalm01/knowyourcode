// Draws a codebase as a country: each folder is a territory, each file a town in it.
import { noise } from "./terrain";
import type { Result, SourceFile } from "./types";

export type Point = { x: number; y: number };
export type Town = Point & { path: string; r: number; kind: "capital" | "port" | "vault" | "town" };
export type Territory = Point & { id: string; label: string; name: string; r: number; outline: string; towns: Town[] };
export type Country = { territories: Territory[]; width: number; height: number; capital?: string };

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const MAX_TOWNS = 40;

/** A wobbly coastline: a circle pushed in and out by noise, the same every time for the same seed. */
export function coast(c: Point, r: number, seed: number): string {
  const steps = 56;
  const points = Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    const k = 0.86 + 0.3 * noise(Math.cos(a) * 1.7 + seed, Math.sin(a) * 1.7 + seed, seed);
    return `${(c.x + Math.cos(a) * r * k).toFixed(1)},${(c.y + Math.sin(a) * r * k).toFixed(1)}`;
  });
  return `M${points.join("L")}Z`;
}

/** Place circles without overlap: biggest in the middle, the rest along a widening spiral. */
export function pack(radii: number[], gap = 34, stretch = 1.6): Point[] {
  const placed: (Point & { r: number })[] = [];
  const order = radii.map((r, i) => ({ r, i })).sort((a, b) => b.r - a.r);
  const out: Point[] = radii.map(() => ({ x: 0, y: 0 }));
  for (const { r, i } of order) {
    for (let step = 0; step < 6000; step++) {
      const d = step * 1.4, a = step * 0.35;
      const p = { x: Math.cos(a) * d * stretch, y: Math.sin(a) * d };
      if (placed.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= o.r + r + gap)) {
        placed.push({ ...p, r });
        out[i] = p;
        break;
      }
    }
  }
  return out;
}

export function chart(result: Result): Country {
  const files = new Map(result.files.map((f) => [f.path, f]));
  const routes = new Set(result.routes.map((r) => r.file));
  const vaults = new Set(result.models.map((m) => m.file));
  const components = result.map.components.slice(0, 20);
  const must = new Set(result.cards.flatMap((c) => c.paths));
  // "hooks" twice says nothing, so a repeated folder name keeps its parent.
  const last = (label: string) => label.split("/").at(-1)!;
  const repeated = new Set(components.map((c) => last(c.label)).filter((n, i, all) => all.indexOf(n) !== i));
  const title = (label: string) => (repeated.has(last(label)) ? label.split("/").slice(-2).join("/") : last(label));
  const members = components.map((c) =>
    c.files.map((p) => files.get(p)).filter((f): f is SourceFile => !!f).sort((a, b) => Number(must.has(b.path)) - Number(must.has(a.path)) || b.score - a.score),
  );
  // The capital is the file the most others lean on.
  const capital = members.flat().sort((a, b) => b.imported_by.length - a.imported_by.length || b.score - a.score)[0]?.path;
  const radii = members.map((list) => 52 + Math.sqrt(Math.min(list.length, MAX_TOWNS)) * 26);
  const centres = pack(radii);

  const left = Math.min(0, ...centres.map((c, i) => c.x - radii[i] * 1.2));
  const right = Math.max(0, ...centres.map((c, i) => c.x + radii[i] * 1.2));
  const top = Math.min(0, ...centres.map((c, i) => c.y - radii[i] * 1.2));
  const bottom = Math.max(0, ...centres.map((c, i) => c.y + radii[i] * 1.2));
  const pad = 24;

  const territories = components.map((c, i) => {
    const centre = { x: centres[i].x - left + pad, y: centres[i].y - top + pad };
    const list = members[i].slice(0, MAX_TOWNS);
    const towns = list.map((f, n): Town => {
      const spread = list.length === 1 ? 0 : Math.sqrt((n + 0.4) / list.length) * radii[i] * 0.66;
      return {
        path: f.path,
        x: centre.x + Math.cos(n * GOLDEN) * spread,
        y: centre.y + Math.sin(n * GOLDEN) * spread,
        r: 4 + Math.min(9, Math.sqrt(f.imported_by.length) * 2.2),
        kind: f.path === capital ? "capital" : routes.has(f.path) ? "port" : vaults.has(f.path) ? "vault" : "town",
      };
    });
    return { id: c.id, label: c.label, name: title(c.label), ...centre, r: radii[i], outline: coast(centre, radii[i], i * 3.7 + 1), towns };
  });
  return { territories, width: right - left + pad * 2, height: bottom - top + pad * 2, capital };
}
