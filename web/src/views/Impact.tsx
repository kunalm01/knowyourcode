import { affected } from "../impact";
import type { SourceFile } from "../types";

export function Impact({ files, paths }: { files: SourceFile[]; paths: string[] }) {
  const hit = affected(files, paths);
  const tests = new Set(files.filter((f) => f.is_test).map((f) => f.path));
  const code = hit.filter((h) => !tests.has(h.path));
  const checking = hit.length - code.length;
  return (
    <details className="impact">
      <summary>What if I change this? {code.length === 1 ? "1 source file" : `${code.length} source files`} could be affected</summary>
      {code.length > 0 && (
        <ul>
          {code.map((h) => (
            <li key={h.path}>
              <code>{h.path}</code> <span className="muted">{h.steps === 1 ? "imports it directly" : `${h.steps} imports away`}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="muted">
        {checking ? `${checking} test file(s) import it, directly or indirectly. ` : "No test imports it. "}
        Based on imports only, so calls made in other ways are not seen.
      </p>
    </details>
  );
}
