import { startCooldown } from "./cooldown";
import type { Changes, Example, Job, Question, RepoRef, Result } from "./types";

export const API = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API + path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      navigator.onLine === false ? "You are offline." : "Could not reach the server. It may still be waking up.",
      0,
    );
  }
  if (!res.ok) {
    const wait = Number(res.headers.get("retry-after"));
    if (res.status === 429 && wait > 0) startCooldown(wait);
    const detail = await res.json().then((j) => j?.detail, () => null);
    if (res.status === 404 && detail === "Not analysed yet.")
      throw new ApiError("The server has not stored this result. Paste the repo link on the start page to analyse it, or use your own key.", 404);
    throw new ApiError(typeof detail === "string" ? detail : `The server returned ${res.status}.`, res.status);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** The free host sleeps; wait for it before sending a request that must not be repeated. */
export async function wake(timeoutMs = 120_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      await call("/health");
      return;
    } catch (e) {
      if (Date.now() > end) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

export const startAnalysis = (url: string) => call<{ job_id?: string; cached?: RepoRef }>("/analyses", { url });
export const getJob = (id: string) => call<Job>(`/analyses/${encodeURIComponent(id)}`);
export const getChanges = (r: RepoRef) => call<Changes>(`/results/${r.owner}/${r.repo}/${r.sha}/changes`);
export const getHealth = () => call<{ ok: boolean; ai: boolean }>("/health");
export const flagQuestion = (id: string) => call<void>(`/questions/${encodeURIComponent(id)}/flag`, undefined, "POST");

const resultPath = (r: RepoRef) => `/results/${r.owner}/${r.repo}/${r.sha}`;
export const getQuestions = (r: RepoRef, cardId: string) =>
  call<{ questions: Question[] }>(`${resultPath(r)}/cards/${encodeURIComponent(cardId)}/questions`, undefined, "POST");

/** Follows a job by SSE and falls back to polling. Returns a stop function. */
export function watchJob(id: string, onJob: (j: Job) => void, onError: (message: string) => void): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let source: EventSource | undefined;
  let failures = 0;
  const stop = () => {
    stopped = true;
    source?.close();
    clearTimeout(timer);
  };
  const handle = (job: Job) => {
    onJob(job);
    if (job.status === "done" || job.status === "failed") stop();
  };
  const poll = async () => {
    try {
      const job = await getJob(id);
      if (stopped) return;
      failures = 0;
      handle(job);
    } catch (e) {
      if (stopped) return;
      const err = e as ApiError;
      if (err.status === 404 || ++failures >= 60) {
        stop();
        onError(err.message);
        return;
      }
    }
    if (!stopped) timer = setTimeout(poll, 2000);
  };
  if (typeof EventSource === "undefined") void poll();
  else {
    source = new EventSource(`${API}/analyses/${encodeURIComponent(id)}/events`);
    source.onmessage = (e) => {
      try {
        handle(JSON.parse(e.data) as Job);
      } catch {
        /* ignore a malformed event; polling takes over if the stream drops */
      }
    };
    source.onerror = () => {
      source?.close();
      if (!stopped) void poll();
    };
  }
  return stop;
}

let listed: Promise<Example[]> | undefined;
/** The list is a static file: fetch it once per visit. */
export function loadExamples(): Promise<Example[]> {
  listed ??= fetchExamples().then((list) => {
    if (!list.length) listed = undefined; // try again next time
    return list;
  });
  return listed;
}

async function fetchExamples(): Promise<Example[]> {
  try {
    const res = await fetch("./examples/index.json");
    const list = res.ok ? await res.json() : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const results = new Map<string, Result>();

/** Examples are static files, so they open even when the API is asleep. */
export async function loadResult(ref: RepoRef): Promise<Result> {
  const key = resultPath(ref);
  const hit = results.get(key);
  if (hit) return hit;
  const example = (await loadExamples()).find((e) => e.owner === ref.owner && e.repo === ref.repo && e.sha === ref.sha);
  let result: Result;
  if (example && /^[\w.-]+\.json$/.test(example.file)) {
    const res = await fetch(`./examples/${example.file}`);
    if (!res.ok) throw new Error("Could not load this example.");
    result = await res.json();
  } else result = await call<Result>(key);
  results.set(key, result);
  return result;
}
type Written = { prompt: string; source: "ai" | "template" };
/** Without a finding id: one prompt covering every weak spot. */
export const getFixPrompt = (r: RepoRef, findingId?: string) =>
  call<Written>(`${resultPath(r)}${findingId ? `/findings/${encodeURIComponent(findingId)}` : ""}/prompt`, undefined, "POST");
export const getCooldown = () => call<{ seconds: number }>("/cooldown");
