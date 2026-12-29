import { Controls, MarkerType, ReactFlow, type Edge, type Node } from "@xyflow/react";
import { useEffect, useMemo, useRef } from "react";
import { layout, NODE_W } from "../layout";
import { enc, resultHref } from "../router";
import { useGotIt } from "../store";
import type { RepoRef, Result } from "../types";
import { Code } from "./Code";
import { Impact } from "./Impact";
import { RouteEdge } from "./RouteEdge";

const EDGES = { route: RouteEdge };

type Props = { result: Result; repo: RepoRef; componentId?: string; file?: string };

export function MapView({ result, repo, componentId, file }: Props) {
  const got = useGotIt(`${repo.owner}/${repo.repo}`);
  const components = result.map.components.slice(0, 20);
  const selected = components.find((c) => c.id === componentId);
  const narrow = typeof matchMedia !== "undefined" && matchMedia("(max-width: 600px)").matches;

  const gotPaths = result.cards.filter((c) => got.has(`${c.id}:${c.hash}`)).flatMap((c) => c.paths);
  const isGot = (path: string) => gotPaths.some((p) => path === p || path.startsWith(p.replace(/\/$/, "") + "/"));
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!file) panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [componentId]);
  const open = (id: string) => (location.hash = resultHref(repo, "map", id));

  const positions = useMemo(
    () => layout(components.map((c) => c.id), result.map.edges, narrow ? 2 : 4),
    [result, narrow],
  );
  const nodes: Node[] = components.map((c) => {
    const done = c.files.filter(isGot).length;
    return {
      id: c.id,
      position: positions.get(c.id)!,
      style: { width: NODE_W },
      data: {
        label: (
          <button className={`node ${done === 0 ? "fog" : done === c.files.length ? "done" : ""}`} aria-pressed={c.id === componentId} title={c.label}>
            <strong>{c.label.split("/").at(-1)}</strong>
            <span>{c.label.includes("/") ? `${c.label.slice(0, c.label.lastIndexOf("/"))} · ` : ""}{c.files.length} {c.files.length === 1 ? "file" : "files"}{done ? ` · ✓ ${done}` : ""}</span>
          </button>
        ),
      },
    };
  });
  const edges: Edge[] = result.map.edges
    .filter((e) => e.from !== e.to && positions.has(e.from) && positions.has(e.to))
    .map((e) => ({
      id: `${e.from}>${e.to}`,
      type: "route",
      source: e.from,
      target: e.to,
      label: e.count > 1 ? String(e.count) : undefined,
      markerEnd: { type: MarkerType.ArrowClosed },
    }));

  if (!components.length) return <p>The parser found no components to draw.</p>;

  const scores = new Map(result.files.map((f) => [f.path, f]));
  const files = selected ? [...selected.files].sort((a, b) => (scores.get(b)?.score ?? 0) - (scores.get(a)?.score ?? 0)) : [];
  const shown = file && selected?.files.includes(file) ? file : undefined;
  const symbols = shown ? (scores.get(shown)?.symbols ?? []) : [];

  return (
    <>
      <p className="muted">Arrows mean “imports”. Pick a region to see its files.</p>
      <p className="legend"><span className="fog">not explored yet</span><span>partly</span><span className="done">you know it</span></p>
      <div className="map">
        <ReactFlow
          key={narrow ? "n" : "w"}
          nodes={nodes}
          edges={edges}
          edgeTypes={EDGES}
          onNodeClick={(_, n) => open(n.id)}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          zoomOnScroll={false}
          preventScrolling={false}
          fitView
          fitViewOptions={{ padding: 0.1, maxZoom: 1 }}
          minZoom={0.2}
        >
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      {selected && (
        <section ref={panel}>
          <h2>{selected.label}</h2>
          <ul className="files">
            {files.map((path) => (
              <li key={path}>
                <a href={`${resultHref(repo, "map", selected.id)}/${enc(path)}`} aria-current={path === shown ? "true" : undefined}>
                  {path}
                </a>
                {isGot(path) && <span className="tag ok">✓ got it</span>}
                {scores.get(path)?.is_test && <span className="tag">test</span>}
              </li>
            ))}
          </ul>
          {shown && (
            <div key={shown} ref={(el) => el?.scrollIntoView({ block: "nearest" })}>
              {symbols.length > 0 && (
                <p>{symbols.map((s) => <code key={`${s.name}${s.line}`} className="chip">{s.name} :{s.line}</code>)}</p>
              )}
              <Impact files={result.files} paths={[shown]} />
              <Code repo={repo} path={shown} />
            </div>
          )}
        </section>
      )}
    </>
  );
}
