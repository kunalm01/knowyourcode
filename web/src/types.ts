// Mirrors docs/API.md.
export type Job = {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  step: "queued" | "fetch" | "parse" | "rank" | "explain" | "done";
  counts: Record<string, number>;
  error: string | null;
  result: RepoRef | null;
};
export type RepoRef = { owner: string; repo: string; sha: string };
export type Citation = { path: string; start: number; end: number; note: string; verified: boolean };
export type Result = {
  repo: { owner: string; name: string; sha: string; default_branch: string; url: string };
  created_at: string;
  pipeline_version: number;
  summary: {
    text: string;
    source: "ai" | "parser";
    languages: Record<string, number>;
    stack: string[];
    entry_points: string[];
    files: number;
    lines: number;
  };
  cards: Card[];
  map: {
    components: { id: string; label: string; files: string[] }[];
    edges: { from: string; to: string; count: number }[];
  };
  files: SourceFile[];
  routes: { method: string; path: string; file: string; line: number; end: number; handler: string; framework: string }[];
  models: { name: string; file: string; line: number; end: number; orm: string }[];
  walkthroughs: { title: string; steps: { label: string; path: string; start: number; end: number; inferred: boolean }[] }[];
  findings: Finding[];
  ai: { used: boolean; model: string | null; notice: string | null };
};
export type SourceFile = {
  path: string;
  language: string;
  lines: number;
  score: number;
  is_test: boolean;
  imports: string[];
  imported_by: string[];
  symbols: { name: string; kind: "function" | "class"; line: number; end: number }[];
};
export type Card = {
  id: string;
  title: string;
  paths: string[];
  score: number;
  reasons: string[];
  what: string;
  breaks: string;
  improve: string | null;
  source: "ai" | "parser";
  citations: Citation[];
  used_by: string[];
  finding_ids: string[];
  copy_prompt: string | null;
  hash: string;
};
export type Changes = {
  previous: { sha: string; created_at: string } | null;
  changed: string[];
  added: string[];
  new_findings: string[];
  fixed: string[];
};
export type Finding = {
  id: string;
  type: "cycle" | "mistake" | "hotspot" | "untested" | "secret" | "vulnerable_dependency";
  severity: "high" | "medium" | "low";
  title: string;
  detail: string;
  fix: string;
  paths: string[];
  line: number | null;
  count: number;
  copy_prompt: string;
};
export type Question = { id: string; question: string; answer: string; citations: Citation[] };
export type Example = RepoRef & { file: string; blurb: string };
