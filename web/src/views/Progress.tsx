import { useEffect, useState } from "react";
import { watchJob } from "../api";
import { resultHref } from "../router";
import type { Job } from "../types";
import { Failure } from "../ui";

const STEPS = [
  ["fetch", "Fetching the code"],
  ["parse", "Parsing files"],
  ["rank", "Ranking what matters"],
  ["explain", "Explaining"],
] as const;

export function Progress({ id }: { id: string }) {
  const [job, setJob] = useState<Job>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError("");
    return watchJob(
      id,
      (j) => {
        setJob(j);
        // replace, so Back does not return to a finished progress screen
        if (j.status === "done" && j.result) location.replace(resultHref(j.result));
      },
      setError,
    );
  }, [id, attempt]);

  const failed = job?.status === "failed" ? job.error || "The analysis failed." : error;
  const at = job?.step === "done" ? STEPS.length : STEPS.findIndex(([s]) => s === job?.step);

  return (
    <section className="survey">
      <h1>{failed ? "The survey stopped" : "Surveying your code"}</h1>
      {!failed && <div className="radar" aria-hidden="true" />}
      {failed ? (
        <Failure message={failed} onRetry={job?.status === "failed" ? undefined : () => setAttempt(attempt + 1)}>
          <a href="#/">Start again</a>
        </Failure>
      ) : (
        <p className="muted" role="status">
          {!job ? "Connecting. " : job.step === "queued" ? "Waiting in the queue. " : ""}
          The free server can take about a minute to wake.
        </p>
      )}
      {!failed && (
        <ol className="steps" aria-live="polite">
          {STEPS.map(([step, label], i) => (
            <li key={step} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
              {label}
            </li>
          ))}
        </ol>
      )}
      {job && !failed && (
        <dl className="counts">
          {Object.entries(job.counts).map(([k, v]) => (
            <div key={k}>
              <dt>{k.replace(/_/g, " ")}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
