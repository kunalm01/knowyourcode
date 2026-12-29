import { useState } from "react";
import { affected } from "../impact";
import { enc, resultHref } from "../router";
import { strata } from "../strata";
import { useGotIt } from "../store";
import type { RepoRef, Result } from "../types";

const name = (path: string) => path.split("/").at(-1)!;

/** The code as a stack of blocks. Press one to see everything that rests on it. */
export function Structure({ result, repo }: { result: Result; repo: RepoRef }) {
  const got = useGotIt(`${repo.owner}/${repo.repo}`);
  const [picked, setPicked] = useState<string>();
  const [round, setRound] = useState(0);
  const rows = strata(result.files);
  if (!rows.length) return <p>There is no code to stack up.</p>;

  const hit = picked ? affected(result.files, [picked]) : [];
  const steps = new Map(hit.map((h) => [h.path, h.steps]));
  const gotPaths = new Set(result.cards.filter((c) => got.has(`${c.id}:${c.hash}`)).flatMap((c) => c.paths));
  const file = result.files.find((f) => f.path === picked);
  const code = hit.filter((h) => !result.files.find((f) => f.path === h.path)?.is_test);
  const card = result.cards.find((c) => picked && c.paths.includes(picked));
  const component = result.map.components.find((c) => picked && c.files.includes(picked));
  const tests = new Set(result.files.filter((f) => f.is_test).map((f) => f.path));
  const weight = new Map(result.files.map((f) => [f.path, f.imported_by.filter((p) => !tests.has(p)).length]));
  const most = Math.max(1, ...weight.values());
  const shown = rows.reduce((n, r) => n + r.length, 0);
  const total = strata(result.files, Infinity).reduce((n, r) => n + r.length, 0);

  return (
    <>
      <p className="muted">
        Each block rests on the blocks below it. Press one to pull it out and see what shakes.
        {shown < total && ` Showing the ${shown} most important of ${total} files.`}
      </p>
      <div className="stack" role="group" aria-label="Files stacked by what they rely on">
        {rows.map((row, i) => (
          <div key={i} className="course">
            {row.map((f) => {
              const wave = steps.get(f.path);
              const mode = f.path === picked ? " pulled" : wave !== undefined ? " shaken" : picked ? " still" : "";
              return (
                <button
                  key={`${f.path}${mode ? round : ""}`}
                  className={`block${mode}${gotPaths.has(f.path) ? " visited" : ""}`}
                  style={{ flexGrow: 1 + (weight.get(f.path)! / most) * 5, animationDelay: `${(wave ?? 0) * 140}ms` }}
                  aria-pressed={f.path === picked}
                  title={f.path}
                  onClick={() => {
                    setPicked(f.path === picked ? undefined : f.path);
                    setRound(round + 1);
                  }}
                >
                  <b>{name(f.path)}</b>
                  <span>{weight.get(f.path) ? `${weight.get(f.path)} rest on it` : "top block"}</span>
                </button>
              );
            })}
          </div>
        ))}
        <div className="ground-line" aria-hidden="true">bedrock</div>
      </div>
      <div className="verdict" aria-live="polite">
        {file ? (
          <>
            <h2>
              {code.length === 0 ? (
                <>Nothing else imports <code>{name(file.path)}</code>, so changing it shakes no other file.</>
              ) : (
                <>Change <code>{name(file.path)}</code> and {code.length === 1 ? "1 other source file" : `${code.length} other source files`} could feel it.</>
              )}
            </h2>
            {code.length > 0 && <p>{code.slice(0, 12).map((h) => <code key={h.path} className="chip">{h.path}</code>)}{code.length > 12 && ` and ${code.length - 12} more`}</p>}
            <div className="row">
              {card && <a className="button" href={resultHref(repo, "card", card.id)}>Read its card</a>}
              {component && <a className="button" href={`${resultHref(repo, "map", component.id)}/${enc(file.path)}`}>Find it on the map</a>}
            </div>
            <p className="muted">Based on imports only, so calls made in other ways are not seen.</p>
          </>
        ) : (
          <p className="muted">Start with a wide block near the bottom: those carry the most.</p>
        )}
      </div>
    </>
  );
}
