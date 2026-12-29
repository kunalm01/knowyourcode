import { useState } from "react";
import { fetchLines, isSafePath } from "../github";
import type { RepoRef } from "../types";
import { Failure, Loading, useAsync } from "../ui";

export type Range = { start: number; end: number };
const CONTEXT = 4;

/** Line-numbered source read from GitHub at the analysed commit, with the cited lines marked. */
export function Code({ repo, path, ranges = [] }: { repo: RepoRef; path: string; ranges?: Range[] }) {
  const [all, setAll] = useState(false);
  const { data, error, retry } = useAsync(() => fetchLines(repo, path), [repo.owner, repo.repo, repo.sha, path]);
  const marked = (n: number) => ranges.some((r) => n >= r.start && n <= r.end);
  const near = (n: number) => !ranges.length || ranges.some((r) => n >= r.start - CONTEXT && n <= r.end + CONTEXT);

  return (
    <figure className="code">
      <figcaption>
        <span className="path">{path}</span>
        <span className="row">
          {ranges.length > 0 && data && (
            <button className="link" onClick={() => setAll(!all)}>
              {all ? "Cited lines only" : "Whole file"}
            </button>
          )}
          {isSafePath(path) && (
            <a href={`https://github.com/${repo.owner}/${repo.repo}/blob/${repo.sha}/${path.split("/").map(encodeURIComponent).join("/")}`} target="_blank" rel="noreferrer noopener">
              GitHub
            </a>
          )}
        </span>
      </figcaption>
      {error ? (
        <Failure message={error} onRetry={retry} />
      ) : !data ? (
        <div className="pad"><Loading lines={8} label="Reading from GitHub…" /></div>
      ) : !data.length ? (
        <p className="muted pad">This file is empty.</p>
      ) : (
        <pre tabIndex={0} aria-label={`Source of ${path}`}>
          {data.map((line, i) => {
            const n = i + 1;
            if (!all && !near(n)) return near(n - 1) ? <span key={n} className="gap">⋯</span> : null;
            return (
              <span key={n} className={marked(n) ? "line hit" : "line"}>
                <span className="no" aria-hidden="true">{n}</span>
                {line}
              </span>
            );
          })}
        </pre>
      )}
    </figure>
  );
}
