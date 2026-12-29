import { useEffect, useState } from "react";
import type { RepoRef, Result } from "../types";
import { Inferred } from "../ui";
import { Code } from "./Code";

export function Walkthrough({ result, repo }: { result: Result; repo: RepoRef }) {
  const [which, setWhich] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const walk = result.walkthroughs[which];
  const last = (walk?.steps.length ?? 1) - 1;
  useEffect(() => {
    if (!playing) return;
    if (step >= last) return setPlaying(false);
    const next = setTimeout(() => setStep(step + 1), 2600);
    return () => clearTimeout(next);
  }, [playing, step, last]);
  if (!walk?.steps.length) return (
    <p>
      No request could be traced. This tab follows a web request through the code, and no web routes (FastAPI, Flask,
      Express or Next.js) were found here.
    </p>
  );
  const at = walk.steps[Math.min(step, walk.steps.length - 1)];

  return (
    <>
      {result.walkthroughs.length > 1 && (
        <div className="row chips">
          {result.walkthroughs.map((w, i) => (
            <button key={i} aria-pressed={i === which} onClick={() => { setWhich(i); setStep(0); }}>{w.title}</button>
          ))}
        </div>
      )}
      <h2>{walk.title}</h2>
      <ol className="trace">
        {walk.steps.map((s, i) => (
          <li key={i}>
            <button aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}>
              <strong>{s.label}</strong>
              <code>{s.path}:{s.start}</code>
            </button>
            {s.inferred && <Inferred />}
          </li>
        ))}
      </ol>
      <div className="stage">
        <Code key={`${which}-${step}`} repo={repo} path={at.path} ranges={[at]} />
      </div>
      <div className="row">
        <button className="primary" onClick={() => { if (step >= last) setStep(0); setPlaying(!playing); }}>
          {playing ? "❚❚ Pause" : "▶ Play the request"}
        </button>
        <button disabled={step === 0} onClick={() => setStep(step - 1)}>← Previous</button>
        <button disabled={step >= walk.steps.length - 1} onClick={() => setStep(step + 1)}>Next step →</button>
      </div>
    </>
  );
}
