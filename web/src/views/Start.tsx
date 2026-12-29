import { useState } from "react";
import { loadExamples, startAnalysis, wake } from "../api";
import { press } from "../cooldown";
import { parseRepoUrl } from "../github";
import { resultHref } from "../router";
import { CostButton, Failure, Loading, useAsync } from "../ui";

export function Start() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const examples = useAsync(loadExamples, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const repo = parseRepoUrl(url);
    if (!repo) return setError("Paste a link like https://github.com/owner/repo");
    if (busy || !press()) return;
    setError("");
    setBusy(true);
    const from = location.hash;
    try {
      await wake();
      const res = await startAnalysis(repo);
      if (location.hash !== from) return; // the user moved on while we waited
      if (res.cached) location.hash = resultHref(res.cached);
      else if (res.job_id) location.hash = `#/job/${encodeURIComponent(res.job_id)}`;
      else throw new Error("The server sent an unexpected reply.");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="start">
      <h1>AI wrote it. Do you know it?</h1>
      <p className="lede">Paste a public GitHub link. Get the few parts that matter, what breaks them, and where they are.</p>
      <form onSubmit={submit} className="urlbox" noValidate>
        <label htmlFor="url" className="sr">GitHub repository URL</label>
        <span aria-hidden="true" className="prompt-sign">$</span>
        <input id="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/repo" autoComplete="off" spellCheck={false} inputMode="url" />
        <CostButton primary busy={busy}>{busy ? "Starting…" : "Explain it"}</CostButton>
      </form>
      {busy && <Loading label="Waking the server. The free one can take about a minute." />}
      {error && <Failure message={error} />}
      <p className="muted">
        Only public repositories are supported (Python, TypeScript, JavaScript). Code excerpts may be sent to an AI model,
        whose free tier may use what it receives.
      </p>
      {!!examples.data?.length && (
        <>
          <h2>Or open an example</h2>
          <ul className="list">
            {examples.data.map((x) => (
              <li key={x.sha + x.repo}>
                <a className="item" href={resultHref(x)}>
                  <strong>{x.owner}/{x.repo}</strong>
                  <span>{x.blurb}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
