import { useState } from "react";
import type { RepoRef, Result } from "../types";
import { Inferred } from "../ui";
import { Code } from "./Code";

export function Walkthrough({ result, repo }: { result: Result; repo: RepoRef }) {
  const [which, setWhich] = useState(0);
  const [step, setStep] = useState(0);
  const walk = result.walkthroughs[which];
  if (!walk?.steps.length) return <p>No request could be traced: the parser found no route it could follow.</p>;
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
      <Code key={`${which}-${step}`} repo={repo} path={at.path} ranges={[at]} />
      <div className="row">
        <button disabled={step === 0} onClick={() => setStep(step - 1)}>← Previous</button>
        <button disabled={step >= walk.steps.length - 1} onClick={() => setStep(step + 1)}>Next step →</button>
      </div>
    </>
  );
}
