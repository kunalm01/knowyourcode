// Decorative: what a result feels like, a route through the parts that matter.
const STOPS = [
  { x: 70, y: 318, name: "models.py", note: "everything rests on it", delay: 0.5 },
  { x: 232, y: 232, name: "billing.py", note: "hard to change", delay: 1.1 },
  { x: 118, y: 128, name: "auth.py", note: "got it", delay: 1.7, done: true },
  { x: 300, y: 62, name: "api.ts", note: "not explored", delay: 2.3 },
];

export function Chart() {
  return (
    <svg className="chart" viewBox="0 0 430 380" aria-hidden="true" focusable="false">
      <path className="route" d="M70 318 C130 320 200 290 232 232 S150 170 118 128 S240 100 300 62" />
      {STOPS.map((s, i) => (
        <g key={s.name} className={s.done ? "stop done" : "stop"} style={{ animationDelay: `${s.delay}s` }}>
          <circle className="halo" cx={s.x} cy={s.y} r="30" />
          <circle className="dot" cx={s.x} cy={s.y} r="15" />
          <text className="num" x={s.x} y={s.y + 5}>{s.done ? "✓" : i + 1}</text>
          <g transform={`translate(${s.x + 24} ${s.y - 20})`}>
            <rect width="132" height="42" rx="9" />
            <text className="name" x="11" y="18">{s.name}</text>
            <text className="note" x="11" y="33">{s.note}</text>
          </g>
        </g>
      ))}
    </svg>
  );
}
