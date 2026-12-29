import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { chart, type Town } from "../country";
import { tour } from "../tour";
import { enc, resultHref } from "../router";
import { setGotIt, useGotIt } from "../store";
import type { RepoRef, Result } from "../types";
import { Code } from "./Code";
import { Impact } from "./Impact";
import { Prose } from "./Prose";
import { Stamps } from "./Stamps";

type Props = { result: Result; repo: RepoRef; componentId?: string; file?: string };

const name = (path: string) => path.split("/").at(-1)!;
const press = (act: () => void) => (e: KeyboardEvent) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    act();
  }
};

export function MapView({ result, repo, componentId, file }: Props) {
  const got = useGotIt(`${repo.owner}/${repo.repo}`);
  const country = useMemo(() => chart(result), [result]);
  const [hover, setHover] = useState<string>();
  const [stopAt, setStopAt] = useState<number>();
  const stops = useMemo(() => tour(result, country.capital), [result, country]);
  const stop = stopAt === undefined ? undefined : stops[stopAt];
  const board = useRef<HTMLDivElement>(null);
  // After the tour layout is in place, so the map lands just under the header.
  useEffect(() => {
    if (stopAt === 0) board.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
  }, [stopAt]);
  const selected = result.map.components.find((c) => c.id === componentId);
  const scores = new Map(result.files.map((f) => [f.path, f]));
  const files = selected ? [...selected.files].sort((a, b) => (scores.get(b)?.score ?? 0) - (scores.get(a)?.score ?? 0)) : [];
  const shown = file && selected?.files.includes(file) ? file : undefined;
  const symbols = shown ? (scores.get(shown)?.symbols ?? []) : [];

  const gotPaths = result.cards.filter((c) => got.has(`${c.id}:${c.hash}`)).flatMap((c) => c.paths);
  const isGot = (path: string) => gotPaths.includes(path);
  const carded = new Set(result.cards.flatMap((c) => c.paths));

  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (componentId && !file) panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [componentId]);

  // On tour the view flies to the stop's territory.
  const here = stop && country.territories.find((t) => t.towns.some((w) => w.path === stop.path));
  const whole = [0, 0, country.width, country.height];
  const near = (t: NonNullable<typeof here>) => {
    const w = Math.max(t.r * 3.4, 420), h = w * (country.height / country.width);
    return [t.x - w / 2, t.y - h / 2, w, h];
  };
  const view = useGlide(here ? near(here) : whole);
  if (!country.territories.length) return <p>The parser found no territories to draw.</p>;

  const towns = new Map(country.territories.flatMap((t) => t.towns.map((w) => [w.path, w] as const)));
  const focus = hover ?? stop?.path ?? shown;
  const at = focus ? scores.get(focus) : undefined;
  // Labels stay the same size on screen however far the view has flown in.
  const zoom = view[2] / Math.max(country.width, 1);
  const roads = (paths: string[] = []) => paths.map((p) => towns.get(p)).filter((w): w is Town => !!w);
  const from = focus ? towns.get(focus) : undefined;
  const neighbours = at ? at.imports.length + at.imported_by.length : 0;
  const goto = (territory: string, path?: string) =>
    (location.hash = path ? `${resultHref(repo, "map", territory)}/${enc(path)}` : resultHref(repo, "map", territory));

  const land = result.map.components.map((c) => {
    const must = c.files.filter((p) => carded.has(p));
    const done = must.filter(isGot).length;
    return { id: c.id, state: must.length && done === must.length ? "done" : done ? "partly" : "fog", must: must.length, done };
  });
  const state = new Map(land.map((l) => [l.id, l]));
  const mustKnow = [...carded].filter((p) => towns.has(p));
  const explored = mustKnow.filter(isGot).length;

  return (
    <>
      <div className="progressline">
        <p className="muted">
          Your code, as a country. Folders are territories, files are towns. Point at a town to see its roads; pick it to read it.
        </p>
      </div>
      <p className="legend">
        <span className="fog">unexplored</span>
        <span className="done">you know it</span>
        <span className="key capital">capital: most relied on</span>
        <span className="key port">port: takes requests</span>
        <span className="key vault">vault: stored data</span>
        <span className="explored">{explored} of {mustKnow.length} must-know towns visited</span>
      </p>
      <div className="row">
        {stop === undefined ? (
          <button className="primary" disabled={!stops.length} onClick={() => setStopAt(0)}>
            ▶ Take the guided tour ({stops.length} stops)
          </button>
        ) : (
          <button onClick={() => setStopAt(undefined)}>End the tour</button>
        )}
        <a className="button" href={resultHref(repo, "atlas")}>Share this atlas</a>
      </div>
      <div className={stop ? "country touring" : "country"} ref={board}>
        <svg viewBox={view.join(" ")} data-zoom={zoom < 0.9 ? "near" : "far"} style={{ minWidth: stop ? 0 : Math.min(country.width, 560), ["--zoom" as string]: zoom }} role="group" aria-label="Map of the code">
          <defs>
            <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" className="hatch" />
            </pattern>
          </defs>
          {country.territories.map((t, i) => (
            <g key={t.id} className={`land ${state.get(t.id)!.state}${t.id === componentId ? " open" : ""}`} style={{ animationDelay: `${i * 90}ms` }}>
              <path className="shore" d={t.outline} transform={`translate(${t.x} ${t.y}) scale(1.14) translate(${-t.x} ${-t.y})`} />
              <path className="shore" d={t.outline} transform={`translate(${t.x} ${t.y}) scale(1.07) translate(${-t.x} ${-t.y})`} />
              <path className="ground" d={t.outline} onClick={() => goto(t.id)} />
              {state.get(t.id)!.state === "fog" && <path className="fogged" d={t.outline} />}
            </g>
          ))}
          {from && at && (
            <g className="roads" aria-hidden="true">
              {roads(at.imports).map((to) => <Road key={`out${to.path}`} a={from} b={to} kind="uses" />)}
              {roads(at.imported_by).map((to) => <Road key={`in${to.path}`} a={to} b={from} kind="used" />)}
            </g>
          )}
          {country.territories.map((t) => (
            <g key={t.id}>
              {t.towns.map((w) => {
                const linked = at && (w.path === focus || at.imports.includes(w.path) || at.imported_by.includes(w.path));
                return (
                  <g
                    key={w.path}
                    className={`town ${w.kind}${isGot(w.path) ? " visited" : ""}${focus && !linked ? " faded" : ""}${w.path === shown ? " here" : ""}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${w.path}${w.kind === "town" ? "" : `, ${w.kind}`}`}
                    onClick={() => goto(t.id, w.path)}
                    onKeyDown={press(() => goto(t.id, w.path))}
                    onPointerEnter={() => setHover(w.path)}
                    onPointerLeave={() => setHover(undefined)}
                    onFocus={() => setHover(w.path)}
                    onBlur={() => setHover(undefined)}
                  >
                    <circle className="hit" cx={w.x} cy={w.y} r={Math.max(14, w.r + 6)} />
                    <Mark town={w} />
                    {/* naming every neighbour of a busy town is unreadable, so only a few get labels */}
                    {(w.path === focus || (w.kind === "capital" && !focus) || (focus && linked && neighbours <= 6)) && (
                      <text x={w.x} y={w.y - w.r - 8 * zoom}>{name(w.path)}</text>
                    )}
                  </g>
                );
              })}
              <a href={resultHref(repo, "map", t.id)} className="placename" aria-label={`Territory ${t.label}, ${state.get(t.id)!.done} of ${state.get(t.id)!.must} must-know visited`}>
                <text x={t.x} y={t.y + t.r * 0.82}>{name(t.label)}</text>
              </a>
            </g>
          ))}
        </svg>
      </div>
      <p className="roadinfo" aria-live="polite">
        {focus && at
          ? `${name(focus)}: relies on ${at.imports.length} file(s), relied on by ${at.imported_by.length}.`
          : "Solid road: something relies on this town. Dashed road: this town relies on something."}
      </p>
      {stop && (
        <aside className="guide" aria-live="polite">
          <p className="step">Stop {stopAt! + 1} of {stops.length}{stop.path === country.capital ? " · the capital" : ""}</p>
          <h3>{stop.card.title}</h3>
          <p className="text"><Prose text={stop.card.what} /></p>
          <p className="text"><b>If you change it:</b> <Prose text={stop.card.breaks} /></p>
          <div className="row">
            <button disabled={stopAt === 0} onClick={() => setStopAt(stopAt! - 1)}>← Back</button>
            <button
              className="primary"
              onClick={() => {
                setGotIt(`${repo.owner}/${repo.repo}`, `${stop.card.id}:${stop.card.hash}`, true);
                setStopAt(stopAt! + 1 < stops.length ? stopAt! + 1 : undefined);
              }}
            >
              Got it, {stopAt! + 1 < stops.length ? "next stop" : "finish"} →
            </button>
            {stopAt! + 1 < stops.length && <button onClick={() => setStopAt(stopAt! + 1)}>Skip</button>}
            <a className="button" href={resultHref(repo, "card", stop.card.id)}>Read the card</a>
          </div>
        </aside>
      )}
      <Stamps result={result} repo={repo} visited={new Set(gotPaths)} />
      {selected && (
        <section ref={panel}>
          <h2>{selected.label}</h2>
          <ul className="files">
            {files.map((path) => (
              <li key={path}>
                <a href={`${resultHref(repo, "map", selected.id)}/${enc(path)}`} aria-current={path === shown ? "true" : undefined}>
                  {path}
                </a>
                {isGot(path) && <span className="tag ok">✓ got it</span>}
                {scores.get(path)?.is_test && <span className="tag">test</span>}
              </li>
            ))}
          </ul>
          {shown && (
            <div key={shown} ref={(el) => el?.scrollIntoView?.({ block: "nearest" })}>
              {symbols.length > 0 && (
                <p>{symbols.map((s) => <code key={`${s.name}${s.line}`} className="chip">{s.name} :{s.line}</code>)}</p>
              )}
              <Impact files={result.files} paths={[shown]} />
              <Code repo={repo} path={shown} />
            </div>
          )}
        </section>
      )}
    </>
  );
}

/** Ease the viewBox towards a target. Jumps straight there if motion is unwanted. */
function useGlide(target: number[]): number[] {
  const [view, setView] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const still = typeof matchMedia === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = current.current;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = still ? 1 : Math.min(1, (now - start) / 600);
      const e = 1 - (1 - t) ** 3;
      current.current = from.map((v, i) => v + (target[i] - v) * e);
      setView(current.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target.join()]);
  return view;
}

function Road({ a, b, kind }: { a: Town; b: Town; kind: "uses" | "used" }) {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const bend = Math.min(30, length / 6);
  const mx = (a.x + b.x) / 2 - ((b.y - a.y) / length) * bend;
  const my = (a.y + b.y) / 2 + ((b.x - a.x) / length) * bend;
  return <path className={`road ${kind}`} d={`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`} />;
}

function Mark({ town: { x, y, r, kind } }: { town: Town }) {
  if (kind === "capital") {
    const star = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2, d = i % 2 ? r * 0.55 : r * 1.35;
      return `${x + Math.cos(a) * d},${y + Math.sin(a) * d}`;
    }).join(" ");
    return <polygon className="mark" points={star} />;
  }
  if (kind === "vault") return <rect className="mark" x={x - r} y={y - r} width={r * 2} height={r * 2} rx="2" />;
  if (kind === "port") return <polygon className="mark" points={`${x},${y - r * 1.3} ${x + r * 1.2},${y + r} ${x - r * 1.2},${y + r}`} />;
  return <circle className="mark" cx={x} cy={y} r={r} />;
}
