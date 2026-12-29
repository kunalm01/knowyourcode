import { useEffect, useState, type ReactNode } from "react";
import { press, useCooldown } from "./cooldown";

export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState({});
    load().then(
      (data) => live && setState({ data }),
      (e: Error) => live && setState({ error: e.message }),
    );
    return () => {
      live = false;
    };
  }, [...deps, attempt]);
  return { ...state, retry: () => setAttempt((a) => a + 1) };
}

export const Loading = ({ label, lines = 0 }: { label: string; lines?: number }) => (
  <div role="status">
    <p className="loading">{label}</p>
    {Array.from({ length: lines }, (_, i) => (
      <span key={i} className="bone" aria-hidden="true" style={{ width: `${92 - ((i * 29) % 45)}%` }} />
    ))}
  </div>
);

export const Failure = ({ message, onRetry, children }: { message: string; onRetry?: () => void; children?: ReactNode }) => (
  <div className="failure" role="alert">
    <p>{message}</p>
    {onRetry && <button onClick={onRetry}>Try again</button>}
    {children}
  </div>
);

export const Inferred = () => (
  <span className="tag warn" title="No citation to the code could be verified for this">
    inferred
  </span>
);

/** A button that costs an AI call or an analysis: shares one visible cooldown with all the others. */
export function CostButton({ busy, onPress, children, primary }: { busy?: boolean; onPress?: () => void; children: ReactNode; primary?: boolean }) {
  const wait = useCooldown();
  return (
    <button
      type={onPress ? "button" : "submit"}
      className={primary ? "primary" : undefined}
      disabled={busy || wait > 0}
      onClick={onPress && (() => press() && onPress())}
    >
      {children}
      {wait > 0 && <span className="wait"> · wait {wait}s</span>}
    </button>
  );
}

export function CopyButton({ text, label = "Copy as prompt" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <>
      <button
        onClick={() => {
          const write = navigator.clipboard?.writeText(text) ?? Promise.reject();
          write.then(() => setState("copied"), () => setState("failed"));
        }}
      >
        {state === "copied" ? "Copied" : label}
      </button>
      {state === "failed" && (
        <>
          <span role="alert">Could not copy. Select the text below.</span>
          <pre className="prompt">{text}</pre>
        </>
      )}
    </>
  );
}
