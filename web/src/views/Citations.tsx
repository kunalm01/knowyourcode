import type { Citation, RepoRef } from "../types";
import { Inferred } from "../ui";
import { Code } from "./Code";

/** One code block per cited file. Only verified ranges are highlighted. */
export function Citations({ repo, citations }: { repo: RepoRef; citations: Citation[] }) {
  const ok = citations.filter((c) => c.verified);
  const paths = [...new Set(ok.map((c) => c.path))];
  return (
    <>
      {!ok.length && <p className="muted">No verified source lines. <Inferred /></p>}
      <ul className="cites">
        {citations.map((c, i) => (
          <li key={i}>
            <code>{c.path}:{c.start}-{c.end}</code> {c.note} {!c.verified && <Inferred />}
          </li>
        ))}
      </ul>
      {paths.map((path) => (
        <Code key={path} repo={repo} path={path} ranges={ok.filter((c) => c.path === path)} />
      ))}
    </>
  );
}
