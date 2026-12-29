import { useEffect, useState } from "react";
import { useKey } from "../ai/key";
import { cardFiles, loadExcerpts, questionsPrompt, SYSTEM, toQuestions } from "../ai/prompt";
import { complete } from "../ai/providers";
import { flagQuestion, getHealth, getQuestions } from "../api";
import type { Card, Question, RepoRef, Result } from "../types";
import { CostButton, Failure, Loading } from "../ui";
import { Citations } from "./Citations";
import { Prose } from "./Prose";

/** The side quest: nothing is generated until the user asks. */
export function TestMe({ repo, result, card }: { repo: RepoRef; result: Result; card: Card }) {
  const key = useKey();
  const [state, setState] = useState<{ busy?: boolean; error?: string; questions?: Question[]; own?: boolean }>({});

  // Say a key is needed up front, instead of offering a button that can only fail.
  const [serverAi, setServerAi] = useState(true);
  useEffect(() => {
    if (!key) getHealth().then((h) => setServerAi(h?.ai !== false), () => {});
  }, [key]);
  const needsKey = !key && !serverAi;

  async function start() {
    setState({ busy: true });
    try {
      if (key) {
        const excerpts = await loadExcerpts(repo, cardFiles(result, card));
        const text = await complete(key, SYSTEM, questionsPrompt(card.title, excerpts));
        setState({ questions: toQuestions(text, excerpts), own: true });
      } else {
        setState({ questions: (await getQuestions(repo, card.id)).questions });
      }
    } catch (e) {
      setState({ error: (e as Error).message });
    }
  }

  return (
    <section className="quest" aria-labelledby="quest">
      <h3 id="quest">Side quest</h3>
      {!state.questions && (
        <>
          <p className="muted">Three questions about this part. Optional, not scored.</p>
          {needsKey ? (
            <>
              <p>Questions need an AI model, and this server has no free one set up.</p>
              <button onClick={() => dispatchEvent(new Event("kyc:settings"))}>Add your own AI key</button>
            </>
          ) : (
            <CostButton busy={state.busy} onPress={start}>Test me</CostButton>
          )}
        </>
      )}
      {state.busy && <Loading label="Writing questions…" />}
      {state.error && (
        <Failure message={state.error}>
          {!key && <p className="muted">You can also add your own AI key with the button at the top.</p>}
        </Failure>
      )}
      {state.questions && (
        <>
          <p className="muted">AI-generated{state.own ? " with your key; stays in this browser" : ""}.</p>
          {state.questions.length === 0 && <p>No questions were produced for this card.</p>}
          <ol className="questions">
            {state.questions.map((q) => <Item key={q.id} q={q} repo={repo} own={!!state.own} />)}
          </ol>
        </>
      )}
    </section>
  );
}

function Item({ q, repo, own }: { q: Question; repo: RepoRef; own: boolean }) {
  const [shown, setShown] = useState<"" | "asked" | "unknown">("");
  const [flag, setFlag] = useState<"" | "sent" | "failed">("");
  return (
    <li>
      <p className="text"><Prose text={q.question} /></p>
      {!shown ? (
        <div className="row">
          <button onClick={() => setShown("asked")}>Show answer</button>
          <button onClick={() => setShown("unknown")}>I don't know</button>
        </div>
      ) : (
        <div role="status">
          {shown === "unknown" && <p className="muted">That is what this is for. Here it is:</p>}
          <p className="text answer"><Prose text={q.answer} /></p>
          <Citations repo={repo} citations={q.citations} />
        </div>
      )}
      <button
        className="link"
        disabled={flag === "sent"}
        onClick={() => (own ? setFlag("sent") : flagQuestion(q.id).then(() => setFlag("sent"), () => setFlag("failed")))}
      >
        {flag === "sent" ? (own ? "Noted. Ignore this one." : "Thanks, flagged.") : "This question is wrong"}
      </button>
      {flag === "failed" && <span role="alert"> Could not send that.</span>}
    </li>
  );
}
