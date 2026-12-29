// The living map behind the pages. A small shader draws contour lines for every pixel on the graphics card,
// so they can flow and swell gently under the pointer while staying smooth.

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
uniform vec3 line, hot, low, high;
out vec4 colour;

float rnd(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float value(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  vec2 d = p - pointer;
  float near = exp(-dot(d, d) / 52000.0);
  // the pointer raises a broad, soft hill, so the lines ease around it
  vec2 q = (p - d * near * 0.16 * lift) / 250.0;
  float h = value(q + vec2(time * 0.022, time * 0.008)) * 0.68
          + value(q * 2.1 - vec2(time * 0.028, -time * 0.018)) * 0.26
          + value(q * 4.2 + time * 0.02) * 0.06;
  h += near * 0.26 * lift;

  float v = h * 14.0;
  float width = max(fwidth(v), 1e-4);
  float thin = 1.0 - smoothstep(0.0, 1.6 * dpr, abs(fract(v - 0.5) - 0.5) / width);
  float major = 1.0 - smoothstep(0.0, 2.4 * dpr, abs(fract(v / 5.0 - 0.5) - 0.5) * 5.0 / width);

  float height = clamp((h - 0.25) * 1.6, 0.0, 1.0);
  vec3 tint = mix(low, high, height);                      // altitude, shaded continuously
  float wash = (0.04 + 0.20 * height * height) * strength;
  float glow = near * lift;
  vec3 stroke = mix(line, hot, clamp(glow * 1.1 + smoothstep(0.55, 0.95, h), 0.0, 1.0));
  float ink = clamp(max(thin * 0.34, major * 0.62) * strength + thin * glow * 0.45, 0.0, 1.0);
  float alpha = ink + wash * (1.0 - ink);
  colour = vec4((stroke * ink + tint * wash * (1.0 - ink)), alpha);  // premultiplied
}`;

/** Reads "#rrggbb" or "rgb(r, g, b)", which is what a colour that is mid-fade reports. */
export function rgb(value: string): [number, number, number] {
  const text = value.trim();
  if (text.startsWith("#")) {
    const n = parseInt(text.slice(1), 16);
    return Number.isNaN(n) ? [0.5, 0.5, 0.5] : [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const parts = text.match(/[\d.]+/g)?.map(Number);
  if (!parts || parts.length < 3) return [0.5, 0.5, 0.5];
  const unit = text.startsWith("color(") ? 1 : 255;
  return [parts[0] / unit, parts[1] / unit, parts[2] / unit];
}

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
    pointer: u("pointer"), line: u("line"), hot: u("hot"), low: u("low"), high: u("high"),
  };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let dpr = Math.min(devicePixelRatio || 1, 2); // full sharpness, stepped down only if frames run long
  let width = 0, height = 0, frame = 0, last = 0, seen = true, slow = 0, fading = 0;
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, lift: 0, on: false };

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
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000) || 1 / 60;
    last = now;
    // a critically damped spring: starts and stops gently, never overshoots
    const w = 7;
    pointer.vx += (w * w * (pointer.tx - pointer.x) - 2 * w * pointer.vx) * dt;
    pointer.vy += (w * w * (pointer.ty - pointer.y) - 2 * w * pointer.vy) * dt;
    pointer.x += pointer.vx * dt;
    pointer.y += pointer.vy * dt;
    pointer.lift += ((pointer.on ? 1 : 0.5) - pointer.lift) * (1 - Math.exp(-dt / 0.6));
    if (now < fading) colours(); // follow a day/night fade frame by frame
    gl!.uniform1f(at.time, still ? 4 : now / 1000);
    gl!.uniform2f(at.pointer, pointer.x, pointer.y);
    gl!.uniform1f(at.lift, pointer.lift);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  function loop(now: number) {
    frame = 0;
    if (!seen || document.hidden) return;
    // A machine that keeps missing frames gets fewer pixels rather than stutter.
    slow = now - last > 24 && now - last < 200 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 40 && dpr > 1) {
      dpr = Math.max(1, dpr - 0.5);
      slow = 0;
      resize();
    }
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

  const move = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    pointer.on = e.clientY >= box.top && e.clientY <= box.bottom;
    if (pointer.on) Object.assign(pointer, { tx: e.clientX - box.left, ty: e.clientY - box.top });
    run();
  };
  const restyle = () => {
    fading = performance.now() + 900;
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
  }
  run();
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener("pointermove", move);
    document.removeEventListener("visibilitychange", run);
    system.removeEventListener("change", restyle);
    sizes.disconnect();
    visible.disconnect();
    themed.disconnect();
  };
}
