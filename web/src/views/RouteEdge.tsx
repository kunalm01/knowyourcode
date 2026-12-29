import { BaseEdge, EdgeLabelRenderer, useInternalNode, type EdgeProps } from "@xyflow/react";

type Box = { x: number; y: number; w: number; h: number };

/** Where the line from this box's centre towards a point leaves the (elliptical) region. */
function rim(box: Box, toX: number, toY: number): [number, number] {
  const dx = toX - box.x, dy = toY - box.y;
  const k = 1 / Math.sqrt((dx * dx) / (box.w * box.w) + (dy * dy) / (box.h * box.h) || 1);
  return [box.x + dx * k, box.y + dy * k];
}

/** A route between two regions: leaves from whichever side faces the other, with a gentle bend. */
export function RouteEdge({ id, source, target, markerEnd, label }: EdgeProps) {
  const a = useInternalNode(source);
  const b = useInternalNode(target);
  if (!a || !b) return null;
  const box = (n: NonNullable<typeof a>): Box => ({
    x: n.internals.positionAbsolute.x + (n.measured.width ?? 0) / 2,
    y: n.internals.positionAbsolute.y + (n.measured.height ?? 0) / 2,
    w: (n.measured.width ?? 0) / 2 + 12,
    h: (n.measured.height ?? 0) / 2 + 12,
  });
  const from = box(a), to = box(b);
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  // Bend to one side of travel, so A→B and B→A do not lie on top of each other.
  const bend = Math.min(36, length / 7);
  const mx = (from.x + to.x) / 2 - ((to.y - from.y) / length) * bend;
  const my = (from.y + to.y) / 2 + ((to.x - from.x) / length) * bend;
  const [sx, sy] = rim(from, mx, my);
  const [tx, ty] = rim(to, mx, my);
  return (
    <>
      <BaseEdge id={id} path={`M${sx},${sy} Q${mx},${my} ${tx},${ty}`} markerEnd={markerEnd} />
      {label && (
        <EdgeLabelRenderer>
          <span className="count" style={{ transform: `translate(-50%,-50%) translate(${(sx + 2 * mx + tx) / 4}px,${(sy + 2 * my + ty) / 4}px)` }}>
            {label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
