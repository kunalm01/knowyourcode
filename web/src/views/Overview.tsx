import { resultHref } from "../router";
import { useGotIt } from "../store";
import type { RepoRef, Result } from "../types";
import { Inferred } from "../ui";
import { ChangesNote } from "./ChangesNote";

export function Overview({ result, repo }: { result: Result; repo: RepoRef }) {
  const got = useGotIt(`${repo.owner}/${repo.repo}`);
  const { summary, cards } = result;
  const known = cards.filter((c) => got.has(`${c.id}:${c.hash}`)).length;
  return (
    <>
      <ChangesNote result={result} repo={repo} />
      <p className="lede">
        {summary.text} {summary.source === "ai" ? <Inferred /> : <span className="tag">parser-only</span>}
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
      <h2>
        Must know <span className="muted">{known}/{cards.length} got</span>
      </h2>
      {!cards.length && <p>No cards: the parser found no supported source files to rank.</p>}
      <ol className="cards">
        {cards.map((card, i) => (
          <li key={card.id}>
            <a className={got.has(`${card.id}:${card.hash}`) ? "item got" : "item"} href={resultHref(repo, "card", card.id)}>
              <span className="rank" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <strong>{card.title}</strong>
              <span>{card.reasons.join(" · ")}</span>
              {got.has(`${card.id}:${card.hash}`) && <span className="tag ok">✓ got it</span>}
            </a>
          </li>
        ))}
      </ol>
    </>
  );
}
