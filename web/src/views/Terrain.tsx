import { useEffect, useRef } from "react";
import { startTerrain } from "../terrain";

export function Terrain() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current && typeof ResizeObserver !== "undefined" ? startTerrain(ref.current) : undefined), []);
  return (
    <div ref={ref} className="terrain" aria-hidden="true">
      <div className="drift">
        <div className="plane">
          <canvas />
          <div className="lens">
            <div className="lens-map">
              <canvas />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
