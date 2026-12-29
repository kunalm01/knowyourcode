import { useEffect, useRef } from "react";

/** A compass whose needle points at your cursor. Only a transform changes, so it costs nothing. */
export function Compass() {
  const needle = useRef<SVGGElement>(null);
  useEffect(() => {
    let turn = 0;
    const point = (e: PointerEvent) => {
      const g = needle.current;
      if (!g) return;
      const box = g.ownerSVGElement!.getBoundingClientRect();
      const aim = (Math.atan2(e.clientX - (box.left + box.width / 2), box.top + box.height / 2 - e.clientY) * 180) / Math.PI;
      turn += ((((aim - turn) % 360) + 540) % 360) - 180; // take the short way round
      g.style.transform = `rotate(${turn}deg)`;
    };
    addEventListener("pointermove", point, { passive: true });
    return () => removeEventListener("pointermove", point);
  }, []);
  return (
    <svg className="compass" viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
      <circle r="44" />
      <circle r="35" className="inner" />
      {Array.from({ length: 24 }, (_, i) => <line key={i} y1="-44" y2={i % 6 ? -40 : -35} transform={`rotate(${i * 15})`} />)}
      <g ref={needle} className="needle">
        <path className="north" d="M0 -32 L7 0 L-7 0 Z" />
        <path d="M0 32 L7 0 L-7 0 Z" />
      </g>
      <circle r="3.5" className="pin" />
    </svg>
  );
}
