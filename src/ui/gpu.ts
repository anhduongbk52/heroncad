/** Vẽ nét bằng card đồ họa (WebGL2). Nét nằm sẵn trong bộ nhớ card: kéo, phóng chỉ đổi phép biến đổi. Máy không có WebGL2 thì View tự vẽ bằng canvas. */
import { Box, overlap } from '../core/geom';
import type { Entity } from '../core/entities';
import { ARC, Look, Mesh, SEG, build } from '../core/mesh';

/** Cách vẽ một kiểu ở lần vẽ này, tính bằng điểm ảnh; undefined là ẩn. */
export interface Pen { rgb: [number, number, number]; w: number; dash: number[] }
interface Chunk { from: number; to: number; es: (Entity | undefined)[]; mesh: Mesh; seg?: Buf; arc?: Buf }
interface Buf { vao: WebGLVertexArrayObject; buf: WebGLBuffer; n: number }
/** Nét của một không gian, chia khối để sửa chỗ nào dựng lại chỗ đó. */
export interface Scene { src: readonly (Entity | undefined)[] | null; chunks: Chunk[]; rest: Entity[]; version: number }
export const newScene = (): Scene => ({ src: null, chunks: [], rest: [], version: -1 });

const ROW = 6, STEPS = 24;
const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D pens; uniform mat2 M; uniform vec2 T, view; uniform float S; uniform vec4 over;`;
const PEN = `
  vec4 c = texelFetch(pens, ivec2(0, int(st)), 0), k = texelFetch(pens, ivec2(1, int(st)), 0);
  col = c.rgb; hw = k.x * .5; dashN = int(k.y); total = k.z; row = int(st);
  if (over.a > 0.) { col = over.rgb; hw = over.a * .5; dashN = 0; }
  if (c.a == 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }`;
const VARY = (d: string) => `flat ${d} vec3 col; flat ${d} float hw, total; flat ${d} int dashN, row;`;
/** Độ phủ của nét đứt tại vị trí p (điểm ảnh) dọc theo nét. Nét mảnh có đầu vuông: hai đoạn nối nhau phủ vừa đúng một lần; nét dày có đầu tròn để góc không bị khuyết. Đường tròn trọn không có đầu mút. */
const DASH = `
float dash(float p) {
  if (dashN == 0) return 1.;
  p = mod(p, total); float c = 0.;
  for (int i = 0; i < dashN; i += 2) {
    vec4 t = texelFetch(pens, ivec2(2 + i / 4, row), 0); vec2 d = (i & 2) == 0 ? t.xy : t.zw;
    c += max(0., min(p + .5, d.y) - max(p - .5, d.x)) + max(0., min(p + .5 - total, d.y) - max(p - .5 - total, d.x)) + max(0., min(p + .5 + total, d.y) - max(p - .5 + total, d.x));
  }
  return min(c, 1.);
}
out vec4 o;
void ink(float x, float y, float len, float s) {
  float a = hw < 1. ? clamp(hw + .5 - abs(y), 0., 1.) * max(0., min(x + .5, len) - max(x - .5, 0.)) : clamp(hw + .5 - length(vec2(max(max(-x, x - len), 0.), y)), 0., 1.);
  a *= dash(s);
  if (a <= 0.) discard; o = vec4(col * a, a); }`;
const SEG_V = `${COMMON}
layout(location=0) in vec4 ab; layout(location=1) in vec2 sk; ${VARY('out')} out vec2 q; flat out float L, s0;
void main() { float st = sk.y; ${PEN}
  vec2 a = M * ab.xy + T, d = M * (ab.zw - ab.xy); L = length(d); d = L > 1e-4 ? d / L : vec2(1., 0.);
  float e = hw + 1.; q = vec2((gl_VertexID & 1) == 0 ? -e : L + e, (gl_VertexID & 2) == 0 ? -e : e); s0 = sk.x * S;
  vec2 p = a + d * q.x + vec2(-d.y, d.x) * q.y; gl_Position = vec4(p / view * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }`;
const SEG_F = `${COMMON} ${VARY('in')} in vec2 q; flat in float L, s0; ${DASH}
void main() { ink(q.x, q.y, L, s0 + clamp(q.x, 0., L)); }`;
// Cung vẽ bằng dải hẹp bám theo đường tròn; khoảng cách tới đường tròn tính ở từng điểm ảnh nên phóng bao nhiêu cũng tròn
const ARC_V = `${COMMON}
layout(location=0) in vec4 cr; layout(location=1) in vec3 wk; uniform float steps; ${VARY('out')} out vec2 q; flat out float R, h, s0, sgn;
void main() { float st = wk.z; ${PEN}
  R = cr.z * S; h = abs(wk.x) * .5; sgn = sign(wk.x); s0 = wk.y * S;
  float mid = cr.w + wk.x * .5, e = hw + 1., pad = min(e / max(R, .5), 3.14159265 - h), H = h + max(pad, 0.), da = H / steps;
  float t = -H + 2. * da * float(gl_VertexID / 2), r = (gl_VertexID & 1) == 0 ? max(0., R * cos(da) - e) : (R + e) / cos(da);
  q = r * vec2(cos(t), sin(t));
  vec2 u = M * vec2(cos(mid), sin(mid)) / S, v = M * vec2(-sin(mid), cos(mid)) / S, p = M * cr.xy + T + u * q.x + v * q.y;
  gl_Position = vec4(p / view * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }`;
const ARC_F = `${COMMON} ${VARY('in')} in vec2 q; flat in float R, h, s0, sgn; ${DASH}
void main() { float r = length(q), a = r > 0. ? atan(q.y, q.x) : 0.;
  bool ring = h > 3.1415;
  ink(ring ? 1. : (a + h) * max(r, .5), r - R, ring ? 2. : 2. * h * max(r, .5), s0 + (h + sgn * clamp(a, -h, h)) * R); }`;

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
export class Gpu {
  readonly canvas = document.createElement('canvas');
  lost = false;
  private gl: WebGL2RenderingContext; private seg!: Prog; private arc!: Prog; private tex!: WebGLTexture;
  private looks: Look[] = []; private ids = new Map<string, number>();
  /** Tăng khi mất bộ nhớ card, để dựng lại mọi khối. */
  private gen = 0; private made = new WeakMap<Scene, number>();
  static make(): Gpu | null { try { return new Gpu(); } catch { return null; } }
  private constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('webgl2');
    this.gl = gl; this.setup();
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.gen++; try { this.setup(); this.lost = false; } catch { /* tiếp tục vẽ bằng canvas */ } });
  }
  private setup() {
    const gl = this.gl;
    const prog = (v: string, f: string): Prog => {
      const p = gl.createProgram()!;
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) ?? 'shader'); gl.attachShader(p, h); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      return { p, u: Object.fromEntries(['pens', 'M', 'T', 'view', 'S', 'over', 'steps'].map(n => [n, gl.getUniformLocation(p, n)])) };
    };
    this.seg = prog(SEG_V, SEG_F); this.arc = prog(ARC_V, ARC_F); this.tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tex); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  private style = (l: Look): number => {
    const k = `${l.layer}\n${l.under?.join('\t') ?? ''}\n${l.cl ?? ''}\n${l.tl ?? ''}\n${l.wl ?? ''}\n${l.color}\n${l.ltype ?? ''}\n${l.lw ?? ''}\n${l.lts ?? ''}\n${l.gap ?? ''}\n${l.wipe ?? ''}`;
    let i = this.ids.get(k);
    if (i === undefined) { i = this.looks.length; this.ids.set(k, i); this.looks.push({ layer: l.layer, under: l.under, cl: l.cl, tl: l.tl, wl: l.wl, color: l.color, ltype: l.ltype, lw: l.lw, lts: l.lts, gap: l.gap, wipe: l.wipe }); }
    return i;
  };
  private upload(a: Float32Array, size: number): Buf | undefined {
    if (!a.length) return undefined;
    const gl = this.gl, vao = gl.createVertexArray()!, buf = gl.createBuffer()!;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    [4, size - 4].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, size * 4, i * 16); gl.vertexAttribDivisor(i, 1); });
    return { vao, buf, n: a.length / size };
  }
  private free(c: Chunk) { for (const b of [c.seg, c.arc]) if (b) { this.gl.deleteVertexArray(b.vao); this.gl.deleteBuffer(b.buf); } }
  dispose(s: Scene) { s.chunks.forEach(c => this.free(c)); s.chunks = []; s.src = null; }
  /** Cho cảnh khớp với danh sách đối tượng: chỉ khối có đối tượng đổi mới dựng lại. */
  sync(s: Scene, es: readonly (Entity | undefined)[], version: number) {
    if (this.made.get(s) !== this.gen) { s.chunks = []; s.src = null; this.made.set(s, this.gen); }
    if (s.src === es && s.version === version) return;
    const keep = s.src === es || s.chunks.length ? s.chunks : [], out: Chunk[] = [];
    const make = (i0: number, i1: number) => { const { mesh, end } = build(es, i0, i1, this.style), c: Chunk = { from: i0, to: end, es: es.slice(i0, end), mesh, seg: this.upload(mesh.seg, SEG), arc: this.upload(mesh.arc, ARC) }; mesh.seg = mesh.arc = new Float32Array(0); out.push(c); return end; };
    let i = 0;
    for (const c of keep) {
      const last = c === keep.at(-1), same = c.from === i && c.to <= es.length && c.es.every((e, j) => e === es[i + j]);
      if (same && !(last && c.to < es.length)) { out.push(c); i = c.to; continue; } // khối cuối nhận đối tượng mới vẽ
      this.free(c);
      const to = last ? es.length : Math.min(es.length, Math.max(i, c.to));
      while (i < to) i = make(i, to);
    }
    while (i < es.length) i = make(i, es.length);
    s.chunks = out; s.src = es; s.version = version; s.rest = out.flatMap(c => c.mesh.rest);
  }
  /** Vẽ cảnh lên this.canvas; see null là không bỏ qua khối nào. m: ma trận từ tọa độ bản vẽ ra điểm ảnh của canvas; clip: vùng điểm ảnh cần vẽ; over: một màu cho mọi nét. */
  draw(s: Scene, w: number, h: number, m: DOMMatrix, see: Box | null, pen: (l: Look) => Pen | undefined, over?: Pen, clip?: { x: number; y: number; w: number; h: number }) {
    const gl = this.gl, S = Math.hypot(m.a, m.b), n = Math.max(1, this.looks.length), t = new Float32Array(n * ROW * 4);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.looks.forEach((l, i) => {
      const p = pen(l), o = i * ROW * 4;
      if (!p) return;
      let d = p.dash; if (d.length % 2) d = [...d, ...d]; if (d.length > 16) d = [];
      t.set([p.rgb[0], p.rgb[1], p.rgb[2], 1, Math.max(1, p.w), d.length, d.reduce((a, b) => a + b, 0), 0], o);
      let at = 0; d.forEach((v, j) => { if (j % 2) at += v; else { t[o + 8 + j] = at; t[o + 9 + j] = at += v; } });
    });
    gl.viewport(0, 0, w, h); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, ROW, n, 0, gl.RGBA, gl.FLOAT, t);
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (clip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(clip.x), Math.floor(h - clip.y - clip.h), Math.ceil(clip.w) + 1, Math.ceil(clip.h) + 1); }
    const vis = see ? s.chunks.filter(c => overlap(c.mesh.box, see)) : s.chunks;
    const both = [[this.seg, 'seg'], [this.arc, 'arc']] as const;
    for (const [g] of both) {
      gl.useProgram(g.p); gl.uniform1i(g.u.pens, 0); gl.uniformMatrix2fv(g.u.M, false, [m.a, m.b, m.c, m.d]); gl.uniform2f(g.u.view, w, h); gl.uniform1f(g.u.S, S);
      gl.uniform4f(g.u.over, ...(over?.rgb ?? [0, 0, 0]) as [number, number, number], over?.w ?? 0); gl.uniform1f(g.u.steps, STEPS);
    }
    // Theo từng khối để nét vẽ sau vẫn nằm trên nét vẽ trước
    for (const c of vis) {
      const { x, y } = c.mesh.o;
      for (const [g, k] of both) {
        const b = c[k]; if (!b) continue;
        gl.useProgram(g.p); gl.uniform2f(g.u.T, m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
        gl.bindVertexArray(b.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, k === 'seg' ? 4 : 2 * STEPS + 2, b.n);
      }
    }
    gl.bindVertexArray(null);
  }
}
let gpu: Gpu | null | undefined;
/** Bộ vẽ dùng chung; null khi máy không hỗ trợ hoặc người dùng đã tắt. */
export const theGpu = (on: boolean) => { if (!on) return null; if (gpu === undefined) gpu = Gpu.make(); return gpu && !gpu.lost ? gpu : null; };
