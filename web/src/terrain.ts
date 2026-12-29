// The living map behind the pages. A small shader draws contour lines for every pixel on the graphics card,
// so they can flow, bend around the pointer and ripple on a click while staying smooth.

/** Value noise, also used to draw coastlines on the country map. */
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

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;       // CSS pixels
uniform float dpr, time, lift, strength;
uniform vec2 pointer;    // CSS pixels from the top left
uniform vec3 ripple;     // x, y, seconds since the click
uniform vec3 line, hot, low, high;
out vec4 colour;

float rnd(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float value(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  vec2 d = p - pointer;
  float near = exp(-dot(d, d) / 24000.0);
  // the pointer raises a hill, and the land is dragged towards it
  vec2 q = (p - d * near * 0.35 * lift) / 230.0;
  float h = value(q + vec2(time * 0.035, time * 0.012)) * 0.62
          + value(q * 2.3 - vec2(time * 0.05, -time * 0.03)) * 0.26
          + value(q * 5.1 + time * 0.04) * 0.12;
  h += near * 0.42 * lift;
  // a ring spreading from a click
  float r = distance(p, ripple.xy), front = ripple.z * 520.0;
  float wave = exp(-pow((r - front) / 46.0, 2.0)) * exp(-ripple.z * 1.4);
  h += wave * 0.14;

  float v = h * 15.0;
  float width = max(fwidth(v), 1e-4);
  float thin = 1.0 - smoothstep(0.0, 1.35, abs(fract(v - 0.5) - 0.5) / width);
  float major = 1.0 - smoothstep(0.0, 2.1, abs(fract(v / 5.0 - 0.5) - 0.5) * 5.0 / width);

  float height = clamp((h - 0.25) * 1.6, 0.0, 1.0);
  vec3 tint = mix(low, high, height);                      // bands of altitude
  float band = floor(v) / 15.0;
  float wash = (0.05 + 0.20 * band * band) * strength;
  float glow = clamp(near * lift * 1.25 + wave, 0.0, 1.0);
  vec3 stroke = mix(line, hot, clamp(glow * 1.3 + smoothstep(0.66, 0.9, h), 0.0, 1.0));
  float ink = max(thin * 0.34, major * 0.62) * strength + thin * glow * 0.7;
  ink = clamp(ink, 0.0, 1.0);
  float alpha = ink + wash * (1.0 - ink);
  colour = vec4((stroke * ink + tint * wash * (1.0 - ink)), alpha);  // premultiplied
}`;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.trim().replace("#", ""), 16);
  return Number.isNaN(n) ? [0.5, 0.5, 0.5] : [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export function startTerrain(canvas: HTMLCanvasElement): () => void {
  const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: true });
  if (!gl) return () => {}; // the page is fine without the decoration
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return () => {};
  gl.useProgram(program);
  const u = (name: string) => gl.getUniformLocation(program, name);
  const at = {
    size: u("size"), dpr: u("dpr"), time: u("time"), lift: u("lift"), strength: u("strength"),
    pointer: u("pointer"), ripple: u("ripple"), line: u("line"), hot: u("hot"), low: u("low"), high: u("high"),
  };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dpr = Math.min(devicePixelRatio || 1, 1.5); // sharp enough, and half the work of full retina
  let width = 0, height = 0, frame = 0, last = 0, seen = true;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, lift: 0, on: false };
  const ripple = { x: 0, y: 0, start: -1e9 };

  function colours() {
    const css = getComputedStyle(canvas);
    const read = (name: string) => rgb(css.getPropertyValue(name));
    gl!.uniform3fv(at.line, read("--contour"));
    gl!.uniform3fv(at.hot, read("--accent"));
    gl!.uniform3fv(at.low, read("--seen"));
    gl!.uniform3fv(at.high, read("--accent"));
    gl!.uniform1f(at.strength, Number(css.getPropertyValue("--terrain")) || 1);
  }

  function draw(now: number) {
    const dt = Math.min(64, now - last) || 16;
    last = now;
    const k = 1 - Math.exp(-dt / 110);
    pointer.x += (pointer.tx - pointer.x) * k;
    pointer.y += (pointer.ty - pointer.y) * k;
    pointer.lift += ((pointer.on ? 1 : 0.55) - pointer.lift) * (1 - Math.exp(-dt / 350));
    gl!.uniform1f(at.time, still ? 4 : now / 1000);
    gl!.uniform2f(at.pointer, pointer.x, pointer.y);
    gl!.uniform1f(at.lift, pointer.lift);
    gl!.uniform3f(at.ripple, ripple.x, ripple.y, (now - ripple.start) / 1000);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  function loop(now: number) {
    frame = 0;
    if (!seen || document.hidden) return;
    draw(now);
    frame = requestAnimationFrame(loop);
  }
  const run = () => {
    if (!frame && !still) frame = requestAnimationFrame(loop);
  };

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const first = !width;
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.uniform2f(at.size, width, height);
    gl!.uniform1f(at.dpr, dpr);
    if (first) Object.assign(pointer, { x: width * 0.72, y: height * 0.45, tx: width * 0.72, ty: height * 0.45 });
    draw(performance.now());
  }

  const inside = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top, in: e.clientY <= box.bottom && e.clientY >= box.top };
  };
  const move = (e: PointerEvent) => {
    const p = inside(e);
    pointer.on = p.in;
    if (p.in) Object.assign(pointer, { tx: p.x, ty: p.y });
    run();
  };
  const down = (e: PointerEvent) => {
    const p = inside(e);
    if (p.in) Object.assign(ripple, { x: p.x, y: p.y, start: performance.now() });
    run();
  };
  const restyle = () => {
    colours();
    draw(performance.now());
  };
  const sizes = new ResizeObserver(resize);
  const visible = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    run();
  });
  const themed = new MutationObserver(restyle);
  const system = matchMedia("(prefers-color-scheme: dark)");

  colours();
  resize();
  sizes.observe(canvas);
  visible.observe(canvas);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  system.addEventListener("change", restyle);
  document.addEventListener("visibilitychange", run);
  if (!still) {
    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerdown", down, { passive: true });
  }
  run();
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener("pointermove", move);
    removeEventListener("pointerdown", down);
    document.removeEventListener("visibilitychange", run);
    system.removeEventListener("change", restyle);
    sizes.disconnect();
    visible.disconnect();
    themed.disconnect();
  };
}
