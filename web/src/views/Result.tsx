import { useEffect } from "react";
import { loadResult } from "../api";
import { isRef } from "../github";
import { resultHref } from "../router";
import type { RepoRef, Result } from "../types";
import { Failure, Loading, useAsync } from "../ui";
import { Atlas } from "./Atlas";
import { CardDetail } from "./CardDetail";
import { MapView } from "./MapView";
import { Overview } from "./Overview";
import { Terrain } from "./Terrain";
import { Structure } from "./Structure";
import { Walkthrough } from "./Walkthrough";
import { Weak } from "./Weak";

const TABS = [["", "Overview"], ["map", "Country"], ["structure", "Structure"], ["walkthrough", "Walkthrough"], ["weak", "Weak spots"], ["atlas", "Atlas"]] as const;

export function ResultView({ refr, rest }: { refr: RepoRef; rest: string[] }) {
  const { data, error, retry } = useAsync(
    () => (isRef(refr) ? loadResult(refr) : Promise.reject(new Error("That result link is not valid."))),
    [],
  );
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.append(meta);
    return () => meta.remove();
  }, []);

  if (error)
    return (
      <Failure message={error} onRetry={retry}>
        <a href="#/">Analyse a repository</a>
      </Failure>
    );
  if (!data) return <Loading lines={6} label="Loading result… the free server can take about a minute to wake." />;
  return <ResultBody result={data} rest={rest} />;
}

export function ResultBody({ result, rest }: { result: Result; rest: string[] }) {
  const ref: RepoRef = { owner: result.repo.owner, repo: result.repo.name, sha: result.repo.sha };
  const [tab = "", arg, arg2] = rest;
  const active = tab === "card" ? "" : tab;

  return (
    <>
      <div className="repo-head">
        <Terrain />
        <h1>
          {ref.owner}/<b>{ref.repo}</b>
        </h1>
        <p>
          <code>{ref.sha.slice(0, 7)}</code> <span className="tag">unofficial</span>{" "}
          <span className="tag">{result.ai.used ? `AI-generated${result.ai.model ? ` · ${result.ai.model}` : ""}` : "parser-only"}</span>
        </p>
        {result.ai.notice && <p className="notice">{result.ai.notice}</p>}
      </div>
      <nav className="tabs" aria-label="Result sections">
        {TABS.map(([id, label]) => (
          <a key={id} href={id ? resultHref(ref, id) : resultHref(ref)} aria-current={active === id ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <div className="view" key={tab + (arg ?? "")}>
      {tab === "card" ? (
        <CardDetail key={arg} result={result} repo={ref} id={arg} />
      ) : tab === "map" ? (
        <MapView result={result} repo={ref} componentId={arg} file={arg2} />
      ) : tab === "atlas" ? (
        <Atlas result={result} repo={ref} />
      ) : tab === "structure" ? (
        <Structure result={result} repo={ref} />
      ) : tab === "walkthrough" ? (
        <Walkthrough result={result} repo={ref} />
      ) : tab === "weak" ? (
        <Weak result={result} repo={ref} />
      ) : (
        <Overview result={result} repo={ref} />
      )}
      </div>
    </>
  );
}
