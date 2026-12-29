import { resultHref } from "../router";
import { useGotIt } from "../store";
import type { RepoRef, Result } from "../types";
import { Inferred } from "../ui";
import { ChangesNote } from "./ChangesNote";
import { Prose } from "./Prose";

export function Overview({ result, repo }: { result: Result; repo: RepoRef }) {
  const got = useGotIt(`${repo.owner}/${repo.repo}`);
  const { summary, cards } = result;
  const known = cards.filter((c) => got.has(`${c.id}:${c.hash}`)).length;
  return (
    <>
      <ChangesNote result={result} repo={repo} />
      <p className="lede">
        <Prose text={summary.text} /> {summary.source === "ai" ? <Inferred /> : <span className="tag">parser-only</span>}
      </p>
      <dl className="facts">
        <div>
          <dt>Stack</dt>
          <dd>{summary.stack.length ? summary.stack.map((s) => <span key={s} className="tag">{s}</span>) : "Not detected"}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>
            {summary.files} files, {summary.lines.toLocaleString("en-US")} lines
            <span className="muted"> ({Object.entries(summary.languages).map(([l, n]) => `${l} ${n}`).join(", ")})</span>
          </dd>
        </div>
        <div>
          <dt>Entry points</dt>
          <dd>
            {summary.entry_points.length
              ? summary.entry_points.map((e) => <code key={e} className="chip">{e}</code>)
              : "None detected"}
          </dd>
        </div>
      </dl>
      <div className="progressline">
        <h2>
          Must know <span className="muted">{known}/{cards.length} got</span>
        </h2>
        <span className="meter" aria-hidden="true">
          {cards.map((c) => <i key={c.id} className={got.has(`${c.id}:${c.hash}`) ? "on" : ""} />)}
        </span>
      </div>
      {!cards.length && <p>No cards: the parser found no supported source files to rank.</p>}
      <ol className="cards">
        {cards.map((card, i) => {
          const done = got.has(`${card.id}:${card.hash}`);
          return (
            <li key={card.id} className={done ? "got" : ""} style={{ "--i": i } as React.CSSProperties}>
              <span className="pin" aria-hidden="true"><span>{i + 1}</span></span>
              <a className="item" href={resultHref(repo, "card", card.id)}>
                <strong style={{ viewTransitionName: `card-${card.id}` }}>{card.title}</strong>
                <span>{card.reasons.join(" · ")}</span>
                {done && <span className="tag ok">✓ got it</span>}
              </a>
            </li>
          );
        })}
      </ol>
    </>
  );
}
