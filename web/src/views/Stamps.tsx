import { resultHref } from "../router";
import type { RepoRef, Result } from "../types";

export type Stamp = { id: string; label: string; done: number; must: number };

export function stamps(result: Result, visited: Set<string>): Stamp[] {
  const must = new Set(result.cards.flatMap((c) => c.paths));
  return result.map.components
    .map((c) => {
      const need = c.files.filter((p) => must.has(p));
      return { id: c.id, label: c.label, must: need.length, done: need.filter((p) => visited.has(p)).length };
    })
    .filter((s) => s.must > 0);
}

/** A passport: a territory is stamped once all its must-know places are marked "got it". */
export function Stamps({ result, repo, visited }: { result: Result; repo: RepoRef; visited: Set<string> }) {
  const all = stamps(result, visited);
  if (!all.length) return null;
  const full = all.filter((s) => s.done === s.must).length;
  return (
    <section className="passport">
      <h2>
        Passport <span className="muted">{full}/{all.length} stamped</span>
      </h2>
      <ul>
        {all.map((s, i) => (
          <li key={s.id}>
            <a href={resultHref(repo, "map", s.id)} className={s.done === s.must ? "stamp inked" : "stamp"} style={{ rotate: `${((i * 47) % 17) - 8}deg` }}>
              <b>{s.label.split("/").at(-1)}</b>
              <span>{s.done === s.must ? "visited" : `${s.done} of ${s.must}`}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
