import { useMemo } from "react";
import { loadResult } from "../api";
import { chart } from "../country";
import { resultHref } from "../router";
import type { Example } from "../types";
import { useAsync } from "../ui";

/** An example, with a small picture of its real country. */
export function ExampleCard({ example }: { example: Example }) {
  const { data } = useAsync(() => loadResult(example), [example.sha]);
  const country = useMemo(() => (data ? chart(data) : undefined), [data]);
  return (
    <li className="tilt">
      <a className="item" href={resultHref(example)}>
        <svg className="mini" viewBox={country ? `0 0 ${country.width} ${country.height}` : "0 0 10 6"} aria-hidden="true">
          {country?.territories.map((t) => (
            <g key={t.id}>
              <path d={t.outline} />
              {t.towns.map((w) => <circle key={w.path} cx={w.x} cy={w.y} r={w.r * 1.3} className={w.kind} />)}
            </g>
          ))}
        </svg>
        <strong>{example.owner}/{example.repo}</strong>
        <span>{example.blurb}</span>
      </a>
    </li>
  );
}
