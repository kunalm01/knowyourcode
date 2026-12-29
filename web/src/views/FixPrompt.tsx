import { useState } from "react";
import { canWrite, savedFix, writeFix } from "../ai/fix";
import { useKey } from "../ai/key";
import type { Finding, RepoRef } from "../types";
import { CopyButton, CostButton, Failure, Loading } from "../ui";

/** For one finding, or (all) for every finding at once. */
export function FixActions({ findings, repo, all = false }: { findings: Finding[]; repo: RepoRef; all?: boolean }) {
  const key = useKey();
  const [fix, setFix] = useState(() => savedFix(repo, findings, all));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const template = all ? "" : findings[0].copy_prompt;
  // Only secrets or vulnerable packages: join their templates, no AI involved.
  const plain = all && !canWrite(findings) ? findings.map((f) => f.copy_prompt).join("\n\n") : "";

  async function write() {
    setBusy(true);
    setError("");
    try {
      setFix(await writeFix(repo, findings, key, all));
    } catch (e) {
      setError(`${(e as Error).message}${all ? "" : " The template still works."}`);
    }
    setBusy(false);
  }

  return (
    <div className="fix">
      <div className="row">
        {template && <CopyButton text={template} label="Copy template" />}
        {plain && <CopyButton text={plain} label="Copy one prompt for all weak spots" />}
        {canWrite(findings) && !fix && (
          <CostButton busy={busy} onPress={write}>
            {all ? "Write one prompt for all weak spots" : "Write a fix prompt"}
          </CostButton>
        )}
      </div>
      {busy && <Loading label="Writing the prompt…" />}
      {error && <Failure message={error} />}
      {fix && (
        <>
          <p className="muted">
            {fix.source === "template" ? "Template (no AI used)." : fix.own ? "AI-written with your key; stays in this browser." : "AI-written."}
            {" "}Read it before you paste it into a coding agent.
          </p>
          <pre className="prompt" tabIndex={0}>{fix.prompt}</pre>
          <CopyButton text={fix.prompt} label={all ? "Copy full prompt" : "Copy fix prompt"} />
        </>
      )}
    </div>
  );
}
