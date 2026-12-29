// A living contour map drawn on canvas: value noise, traced with marching squares.
// The pointer raises a hill, so the lines bend around it.

const CELL = 14;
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

export function startTerrain(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let width = 0, height = 0, cols = 0, rows = 0, field = new Float32Array(0);
  let frame = 0, last = 0, visible = true;
  const pointer = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4 };

  function size() {
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2);
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx!.setTransform(scale, 0, 0, scale, 0, 0);
    cols = Math.ceil(width / CELL) + 1;
    rows = Math.ceil(height / CELL) + 1;
    field = new Float32Array(cols * rows);
    draw(performance.now());
  }

  function draw(now: number) {
    const t = now / 14000;
    pointer.x += (pointer.tx - pointer.x) * 0.12;
    pointer.y += (pointer.ty - pointer.y) * 0.12;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = i * CELL, y = j * CELL;
        const d = ((x - pointer.x) ** 2 + (y - pointer.y) ** 2) / 16000;
        field[j * cols + i] =
          noise(x / 190, y / 190, t) * 0.75 + noise(x / 70, y / 70, t * 1.7) * 0.25 + (d < 6 ? 0.34 * Math.exp(-d) : 0);
      }
    const style = getComputedStyle(canvas);
    const line = style.getPropertyValue("--contour").trim() || "#888";
    const strong = style.getPropertyValue("--accent").trim() || "#e4572e";
    ctx!.clearRect(0, 0, width, height);
    for (let l = 1; l <= LEVELS; l++) {
      const level = 0.18 + (l / (LEVELS + 1)) * 0.72;
      const major = l % 4 === 0;
      ctx!.beginPath();
      for (let j = 0; j < rows - 1; j++)
        for (let i = 0; i < cols - 1; i++) {
          const a = field[j * cols + i], b = field[j * cols + i + 1];
          const c = field[(j + 1) * cols + i + 1], d = field[(j + 1) * cols + i];
          const seg = SEGMENTS[(a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0)];
          for (let s = 0; s < seg.length; s++) {
            const e = seg[s];
            const px = e === 0 ? i + (level - a) / (b - a) : e === 2 ? i + (level - d) / (c - d) : e === 1 ? i + 1 : i;
            const py = e === 1 ? j + (level - b) / (c - b) : e === 3 ? j + (level - a) / (d - a) : e === 2 ? j + 1 : j;
            if (s % 2) ctx!.lineTo(px * CELL, py * CELL);
            else ctx!.moveTo(px * CELL, py * CELL);
          }
        }
      ctx!.strokeStyle = level > 0.72 ? strong : line;
      ctx!.globalAlpha = level > 0.72 ? 0.75 : major ? 0.6 : 0.28;
      ctx!.lineWidth = major ? 1.3 : 0.8;
      ctx!.stroke();
    }
    ctx!.globalAlpha = 1;
  }

  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    if (!visible || document.hidden || now - last < 33) return; // 30 fps is plenty
    last = now;
    draw(now);
  }

  const move = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    pointer.tx = e.clientX - box.left;
    pointer.ty = e.clientY - box.top;
    if (pointer.x < -5000) Object.assign(pointer, { x: pointer.tx, y: pointer.ty });
  };
  const sizes = new ResizeObserver(size);
  const seen = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
  sizes.observe(canvas);
  seen.observe(canvas);
  if (!still) {
    addEventListener("pointermove", move, { passive: true });
    frame = requestAnimationFrame(loop);
  }
  size();
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener("pointermove", move);
    sizes.disconnect();
    seen.disconnect();
  };
}
