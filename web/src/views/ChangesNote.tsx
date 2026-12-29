import { useEffect, useState } from "react";
import { getChanges } from "../api";
import { resultHref } from "../router";
import type { Changes, RepoRef, Result } from "../types";

/** Shown only when this repo was analysed before. Silent if the server is asleep or has no history. */
export function ChangesNote({ result, repo }: { result: Result; repo: RepoRef }) {
  const [changes, setChanges] = useState<Changes | null>(null);
  useEffect(() => {
    let live = true;
    setChanges(null);
    getChanges(repo).then((c) => live && setChanges(c), () => {});
    return () => {
      live = false;
    };
  }, [repo.owner, repo.repo, repo.sha]);
  if (!changes?.previous) return null;
  const cards = result.cards.filter((c) => changes.changed.includes(c.id) || changes.added.includes(c.id));
  return (
    <section className="notice">
      <p>
        <strong>Since {changes.previous.sha.slice(0, 7)}:</strong> {cards.length} must-know part(s) changed or are new,{" "}
        {changes.new_findings.length} new weak spot(s), {changes.fixed.length} fixed.
      </p>
      <ul>
        {cards.map((c) => (
          <li key={c.id}>
            <a href={resultHref(repo, "card", c.id)}>{c.title}</a> {changes.added.includes(c.id) ? "(new)" : "(changed)"}
          </li>
        ))}
      </ul>
    </section>
  );
}
