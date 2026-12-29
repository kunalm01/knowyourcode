// A self-contained picture of the country, for sharing. No code is included, only names.
import type { Country } from "./country";

const C = { paper: "#f2eddf", sheet: "#fbf8ef", land: "#ece5d2", ink: "#14213d", muted: "#57607a", line: "#cfc5a8", accent: "#c8451f", seen: "#12705f", wash: "#d5ebe2" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const short = (s: string) => s.split("/").at(-1)!;

export function poster(country: Country, visited: Set<string>, must: Set<string>, title: string): string {
  const W = 1200, H = 900, top = 150, bottom = 90;
  const scale = Math.min((W - 80) / country.width, (H - top - bottom) / country.height, 1.5);
  const dx = (W - country.width * scale) / 2, dy = top + (H - top - bottom - country.height * scale) / 2;
  const total = [...must].length;
  const seen = [...must].filter((p) => visited.has(p)).length;
  // Each label tries above, below, right and left of its town, and takes the first clear spot.
  const towns = country.territories.flatMap((t) => t.towns);
  const taken: { x: number; y: number; w: number }[] = [];
  const clear = (x: number, y: number, w: number) =>
    !taken.some((t) => Math.abs(t.y - y) < 13 && Math.abs(t.x - x) < (t.w + w) / 2) &&
    !towns.some((o) => Math.abs(o.x - x) < w / 2 + o.r && o.y + o.r > y - 9 && o.y - o.r < y + 3);
  const place = (town: { x: number; y: number; r: number }, text: string, always: boolean) => {
    const w = text.length * 6.7;
    const { x, y, r } = town;
    const spots = [
      [x, y - r - 6], [x, y + r + 13], [x + r + 5 + w / 2, y + 4], [x - r - 5 - w / 2, y + 4],
      [x, y - r - 20], [x, y + r + 27], [x + r + 5 + w / 2, y - 14], [x - r - 5 - w / 2, y - 14],
      [x + r + 5 + w / 2, y + 18], [x - r - 5 - w / 2, y + 18], [x, y - r - 34], [x, y + r + 41],
    ];
    const spot = spots.find(([sx, sy]) => clear(sx, sy, w)) ?? (always ? spots[4] : undefined);
    if (spot) taken.push({ x: spot[0], y: spot[1], w });
    return spot;
  };
  // territory names are already on the map: keep town labels off them
  for (const t of country.territories) taken.push({ x: t.x, y: t.y + t.r * 0.82 - 4, w: t.name.length * 10 });
  const named = new Map<string, number[]>();
  [...towns]
    .filter((w) => w.kind === "capital" || must.has(w.path))
    .sort((a, b) => Number(b.kind === "capital") - Number(a.kind === "capital"))
    .forEach((w) => {
      const spot = place(w, short(w.path), true); // every must-know place is named
      if (spot) named.set(w.path, spot);
    });
  const labels: string[] = [];
  const land = country.territories
    .map((t) => {
      const need = t.towns.filter((w) => must.has(w.path));
      const done = need.length > 0 && need.every((w) => visited.has(w.path));
      const drawn = t.towns
        .map((w) => {
          const fill = visited.has(w.path) ? C.seen : w.kind === "capital" ? C.accent : C.sheet;
          const at = named.get(w.path);
          const label = at
            ? `<text x="${at[0]}" y="${at[1]}" font-size="11" font-family="monospace" text-anchor="middle" fill="${C.ink}" stroke="${C.sheet}" stroke-width="3" paint-order="stroke">${esc(short(w.path))}</text>`
            : "";
          labels.push(label);
          return `<circle cx="${w.x}" cy="${w.y}" r="${w.r}" fill="${fill}" stroke="${C.ink}" stroke-width="1.5"/>`;
        })
        .join("");
      return `<path d="${t.outline}" fill="${done ? C.wash : C.land}" stroke="${done ? C.seen : C.ink}" stroke-width="1.5"/>${drawn}` +
        `<text x="${t.x}" y="${t.y + t.r * 0.82}" font-size="19" font-style="italic" font-family="Georgia, serif" text-anchor="middle" fill="${C.ink}" stroke="${C.land}" stroke-width="4" paint-order="stroke">${esc(t.name)}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${C.paper}"/><rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="${C.ink}" stroke-width="2"/>
<text x="50" y="86" font-size="44" font-family="Georgia, serif" fill="${C.ink}">The country of <tspan font-style="italic" fill="${C.accent}">${esc(title)}</tspan></text>
<text x="50" y="122" font-size="19" font-family="Georgia, serif" fill="${C.muted}">${country.territories.length} territories · ${country.territories.reduce((n, t) => n + t.towns.length, 0)} towns · ${seen} of ${total} must-know places visited</text>
<g transform="translate(${dx} ${dy}) scale(${scale})">${land}${labels.join("")}</g>
<text x="50" y="${H - 48}" font-size="16" font-family="Georgia, serif" fill="${C.muted}">AI wrote it. Do you know it?</text>
<text x="${W - 50}" y="${H - 48}" font-size="16" font-family="Georgia, serif" text-anchor="end" fill="${C.ink}">knowyourcode · unofficial</text>
</svg>`;
}
