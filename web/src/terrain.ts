// A contour map: value noise, traced with marching squares.
// It is drawn once. All movement is done by moving finished layers, which the graphics card does
// without any redrawing, so it stays smooth on any machine.

const CELL = 10;
const LEVELS = 11;

const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = ease(x - xi), v = ease(y - yi), w = ease(z - zi);
  const at = (dz: number) =>
    mix(
      mix(hash(xi, yi, zi + dz), hash(xi + 1, yi, zi + dz), u),
      mix(hash(xi, yi + 1, zi + dz), hash(xi + 1, yi + 1, zi + dz), u),
      v,
    );
  return mix(at(0), at(1), w);
}

// For each of the 16 corner cases: which cell edges (0 top, 1 right, 2 bottom, 3 left) a line joins.
const SEGMENTS: number[][] = [
  [], [3, 2], [2, 1], [3, 1], [0, 1], [3, 0, 2, 1], [0, 2], [3, 0],
  [3, 0], [0, 2], [0, 1, 3, 2], [0, 1], [3, 1], [2, 1], [3, 2], [],
];

type Segment = [number, number, number, number];

/** The contour segments for one level, in pixels. */
function trace(field: Float32Array, cols: number, rows: number, level: number): Segment[] {
  const out: Segment[] = [];
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const a = field[j * cols + i], b = field[j * cols + i + 1];
      const c = field[(j + 1) * cols + i + 1], d = field[(j + 1) * cols + i];
      const seg = SEGMENTS[(a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0)];
      for (let s = 0; s < seg.length; s += 2) {
        const at = (e: number) => [
          (e === 0 ? i + (level - a) / (b - a) : e === 2 ? i + (level - d) / (c - d) : e === 1 ? i + 1 : i) * CELL,
          (e === 1 ? j + (level - b) / (c - b) : e === 3 ? j + (level - a) / (d - a) : e === 2 ? j + 1 : j) * CELL,
        ];
        out.push([...at(seg[s]), ...at(seg[s + 1])] as Segment);
      }
    }
  return out;
}

function paint(canvas: HTMLCanvasElement, width: number, height: number, levels: Segment[][], hot: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const scale = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  const style = getComputedStyle(canvas);
  const colour = style.getPropertyValue(hot ? "--accent" : "--contour").trim() || "#888";
  levels.forEach((segments, l) => {
    const major = (l + 1) % 4 === 0;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of segments) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.strokeStyle = colour;
    ctx.globalAlpha = hot ? (major ? 0.95 : 0.55) : major ? 0.5 : 0.24;
    ctx.lineWidth = major ? 1.4 : 0.9;
    ctx.stroke();
  });
}

/**
 * `host` holds two canvases of the same map: a quiet one, and a bright one seen only through a lens that follows
 * the pointer. Only `transform` changes while the pointer moves.
 */
export function startTerrain(host: HTMLElement): () => void {
  const plane = host.querySelector<HTMLElement>(".plane")!;
  const lens = host.querySelector<HTMLElement>(".lens")!;
  const inner = host.querySelector<HTMLElement>(".lens-map")!;
  const [quiet, bright] = host.querySelectorAll("canvas");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  const margin = 40; // room for the drift and parallax, so no edge ever shows
  let width = 0, height = 0, frame = 0, last = 0, pending = 0;
  const at = { x: 0, y: 0 }, to = { x: 0, y: 0 };

  function draw() {
    const box = host.getBoundingClientRect();
    if (Math.abs(box.width - width) < 40 && Math.abs(box.height - height) < 40) return;
    width = box.width;
    height = box.height;
    const w = width + margin * 2, h = height + margin * 2;
    const cols = Math.ceil(w / CELL) + 1, rows = Math.ceil(h / CELL) + 1;
    const field = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++)
        field[j * cols + i] = noise((i * CELL) / 190, (j * CELL) / 190, 0.4) * 0.78 + noise((i * CELL) / 75, (j * CELL) / 75, 2.1) * 0.22;
    const levels = Array.from({ length: LEVELS }, (_, l) => trace(field, cols, rows, 0.18 + ((l + 1) / (LEVELS + 1)) * 0.72));
    paint(quiet, w, h, levels, false);
    paint(bright, w, h, levels, true);
  }

  function place() {
    const px = still ? 0 : (at.x / Math.max(width, 1) - 0.5) * -18;
    const py = still ? 0 : (at.y / Math.max(height, 1) - 0.5) * -12;
    plane.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    // The lens moves one way and its contents the other, so the bright lines stay registered with the quiet ones.
    lens.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
    inner.style.transform = `translate3d(${-at.x}px, ${-at.y}px, 0)`;
  }

  function step(now: number) {
    // Same feel at 60 or 120 Hz.
    const k = 1 - Math.exp(-(now - last) / 90);
    last = now;
    at.x += (to.x - at.x) * k;
    at.y += (to.y - at.y) * k;
    place();
    frame = Math.abs(to.x - at.x) + Math.abs(to.y - at.y) > 0.3 ? requestAnimationFrame(step) : 0; // rest when still
  }

  const move = (e: PointerEvent) => {
    const box = host.getBoundingClientRect();
    to.x = e.clientX - box.left;
    to.y = e.clientY - box.top;
    host.classList.add("live");
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(step);
    }
  };
  const sizes = new ResizeObserver(() => {
    clearTimeout(pending);
    pending = window.setTimeout(draw, width ? 150 : 0);
  });
  const themed = new MutationObserver(() => {
    width = 0;
    draw();
  });
  const system = matchMedia("(prefers-color-scheme: dark)");
  const recolour = () => {
    width = 0;
    draw();
  };

  draw();
  at.x = to.x = width * 0.72;
  at.y = to.y = height * 0.45;
  place();
  sizes.observe(host);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  system.addEventListener("change", recolour);
  if (fine && !still) addEventListener("pointermove", move, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(pending);
    removeEventListener("pointermove", move);
    system.removeEventListener("change", recolour);
    sizes.disconnect();
    themed.disconnect();
  };
}
