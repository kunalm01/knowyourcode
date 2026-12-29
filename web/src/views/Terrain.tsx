import { useEffect, useRef } from "react";
import { startTerrain } from "../terrain";

export function Terrain({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => (ref.current && typeof ResizeObserver !== "undefined" ? startTerrain(ref.current) : undefined), []);
  return <canvas ref={ref} className={`terrain ${className}`} aria-hidden="true" />;
}
