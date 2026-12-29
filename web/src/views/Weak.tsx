import { useState } from "react";
import type { Finding, RepoRef, Result } from "../types";
import { Code } from "./Code";
import { FixActions } from "./FixPrompt";

const GROUPS: [Finding["type"], string][] = [
  ["secret", "Possible secrets"],
  ["vulnerable_dependency", "Vulnerable dependencies"],
  ["mistake", "Common mistakes"],
  ["cycle", "Import cycles"],
  ["hotspot", "Hotspots"],
  ["untested", "No tests"],
];
const RANK = { high: 0, medium: 1, low: 2 };

export function Weak({ result, repo }: { result: Result; repo: RepoRef }) {
  if (!result.findings.length) return <p>No weak spots found by the checks we run. That is not proof there are none.</p>;
  return (
    <>
      <div className="tally">
        {(["high", "medium", "low"] as const).map((level) => (
          <div key={level} className={level}>
            <b>{result.findings.filter((f) => f.severity === level).length}</b> {level} risk
          </div>
        ))}
      </div>
      <FixActions findings={result.findings} repo={repo} all />
      {GROUPS.map(([type, title]) => {
        const list = result.findings.filter((f) => f.type === type).sort((a, b) => RANK[a.severity] - RANK[b.severity]);
        return list.length ? (
          <section key={type}>
            <h2>{title}</h2>
            <ul className="list">
              {list.map((f) => <Row key={f.id} f={f} repo={repo} />)}
            </ul>
          </section>
        ) : null;
      })}
    </>
  );
}

function Row({ f, repo }: { f: Finding; repo: RepoRef }) {
  const [show, setShow] = useState(false);
  // Anyone can open a result, so secrets and vulnerable packages never show a location.
  const hidden = f.type === "secret" || f.type === "vulnerable_dependency";
  const paths = hidden ? [] : f.paths;
  return (
    <li className="finding">
      <p>
        <span className={`tag ${f.severity}`}>{f.severity}</span> <strong>{f.title}</strong>
        {hidden && <span className="muted"> · {f.count} found</span>}
      </p>
      <p className="text">{f.detail}</p>
      <p className="text"><b>Fix:</b> {f.fix}</p>
      {paths.length > 0 && (
        <p>
          {paths.map((p, i) => <code key={p} className="chip">{p}{i === 0 && f.line ? `:${f.line}` : ""}</code>)}
          <button className="link" aria-expanded={show} onClick={() => setShow(!show)}>{show ? "Hide code" : "Show code"}</button>
        </p>
      )}
      <FixActions findings={[f]} repo={repo} />
      {show && paths[0] && <Code repo={repo} path={paths[0]} ranges={f.line ? [{ start: f.line, end: f.line }] : []} />}
    </li>
  );
}
