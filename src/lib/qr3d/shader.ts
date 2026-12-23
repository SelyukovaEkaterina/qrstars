/** WGSL: трассировщик путей и шумоподавление. Раскладка параметров `P` — в `renderer.ts`. */
export const QR3D_WGSL = /* wgsl */ `// Трассировщик путей для QR-карточки. Координаты карточки: 1 = модуль, верх плиты z=0.
@group(0) @binding(0) var<storage, read> P: array<vec4f>;
@group(0) @binding(1) var<storage, read> C: array<vec4f>;      // 2 vec4 на модуль: (z, высота, полуширина, есть), (rgb, 0)
@group(0) @binding(2) var<storage, read_write> A: array<vec4f>; // накопление
@group(0) @binding(3) var<storage, read_write> O: array<u32>;   // rgba8
@group(0) @binding(6) var<storage, read_write> B: array<vec4f>; // второй буфер шумоподавления
@group(0) @binding(5) var<storage, read> D: array<f32>; // контуры значка: два слоя SDF 128×128 в квадрате ±4.6
@group(0) @binding(7) var<storage, read> L: array<u32>; // свой логотип, rgba8 256×256
@group(0) @binding(4) var<storage, read_write> G: array<vec4f>; // признаки первого попадания: альбедо, нормаль+id

const PI = 3.14159265;
const EPS = 0.0015;
const FAR = 1e9;
var<private> gA: vec3f;
var<private> gN: vec4f;
var<private> seed: u32;
fn rnd() -> f32 {
  seed = seed * 747796405u + 2891336453u;
  let w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
  return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0;
}

// Равномерная последовательность вместо случайных чисел для того, что сильнее всего шумит: точка в пикселе, объектив, прямой свет.
var<private> pix: u32; var<private> idx: u32; var<private> primary: bool;
const ALPHA = array<f32, 10>(0.7548776662, 0.5698402910, 0.4142135624, 0.7320508076, 0.2360679775, 0.6457513111, 0.3166247904, 0.6055512755, 0.1231056256, 0.3588989435);
fn sq(dim: i32) -> f32 {
  if (!primary) { return rnd(); }
  var al = ALPHA; var h = (pix ^ (u32(dim) * 0x9E3779B9u)) * 0x85EBCA6Bu; h = (h ^ (h >> 13u)) * 0xC2B2AE35u; h ^= h >> 16u;
  return fract(f32(h >> 8u) / 16777216.0 + fract(f32(idx) * al[dim]));
}
fn tent(u: f32) -> f32 { let v = 2.0 * u - 1.0; return sign(v) * (1.0 - sqrt(max(1.0 - abs(v), 0.0))); }

struct Hit { t: f32, n: vec3f, id: i32, k: i32, col: vec3f, rough: f32, metal: f32, trans: f32, emis: vec3f };
// id: 0 модуль, 1 глазок, 2 значок, 3 плита, 4 неон, 5 фон, 6 шар

fn rr2(p: vec2f, h: f32, r: f32) -> f32 { let q = abs(p) - vec2f(h - r); return length(max(q, vec2f(0))) + min(max(q.x, q.y), 0.0) - r; }
fn rrb(p: vec2f, h: vec2f, r: f32) -> f32 { let q = abs(p) - h + r; return length(max(q, vec2f(0))) + min(max(q.x, q.y), 0.0) - r; }
fn extr(d: f32, z: f32, hz: f32, r: f32) -> f32 { let w = vec2f(d + r, abs(z) - hz + r); return min(max(w.x, w.y), 0.0) + length(max(w, vec2f(0))) - r; }
fn sdf(p: vec2f, layer: i32) -> f32 {
  let q = clamp((p + 4.6) / 9.2, vec2f(0), vec2f(0.9999)) * 127.0; let i = vec2i(q); let f = q - vec2f(i); let o = layer * 16384 + i.y * 128 + i.x;
  return mix(mix(D[o], D[o + 1], f.x), mix(D[o + 128], D[o + 129], f.x), f.y);
}
fn badgeLocal(p0: vec3f) -> vec3f {
  let b = P[14]; let r = P[16]; var p = p0 - vec3f(0, 0, b.y);
  let cy = cos(b.z); let sy = sin(b.z); p = vec3f(cy * p.x - sy * p.z, p.y, sy * p.x + cy * p.z);
  let cx = cos(r.x); let sx = sin(r.x); p = vec3f(p.x, cx * p.y - sx * p.z, sx * p.y + cx * p.z);
  return p / b.w;
}
// x — плашка (или сама фигура), y — рисунок, z — акцент
fn badgeParts(p0: vec3f) -> vec3f {
  let p = vec3f(select(-p0.x, p0.x, p0.z >= 0.0), p0.yz); // на обороте рисунок не зеркальный
  let t = P[60]; let g = sdf(p.xy, 0);
  if (t.x <= 0.0) { return vec3f(extr(g, p.z, 1.0, P[63].w), FAR, FAR); }
  let ac = select(FAR, extr(sdf(p.xy, 1), p.z, 1.12, 0.14), t.w > 0.5);
  return vec3f(extr(rrb(p.xy, t.xy, t.z), p.z, 0.8, 0.38), extr(g, p.z, 1.12, 0.14), ac);
}
fn finderC(k: i32) -> vec2f { let h = P[1].x * 0.5 - 3.5; if (k == 0) { return vec2f(-h, h); } if (k == 1) { return vec2f(h, h); } return vec2f(-h, -h); }

fn map(id: i32, k: i32, p: vec3f) -> f32 {
  switch id {
    case 0 {
      let c = C[k * 2]; let N = i32(P[1].x); let h2 = P[1].x * 0.5;
      let ctr = vec3f(f32(k % N) - h2 + 0.5, h2 - f32(k / N) - 0.5, c.x + c.y * 0.5);
      var hs = vec3f(c.z, c.z, c.y * 0.5); let r = min(P[19].w, min(c.z, c.y * 0.5) * 0.98); var v = p - ctr;
      if (P[18].z > 1.5) { // кубик с шипом
        let u = vec2f(length(v.xy) - 0.24, abs(v.z) - hs.z + 0.05); let stud = length(max(u, vec2f(0))) + min(max(u.x, u.y), 0.0) - 0.05;
        hs.z -= 0.13; v.z += 0.13; let b = abs(v) - hs + r;
        return min(stud, length(max(b, vec3f(0))) + min(max(b.x, max(b.y, b.z)), 0.0) - r);
      }
      if (P[18].z > 0.5) { let u = vec2f(length(v.xy), abs(v.z)) - hs.xz + r; return length(max(u, vec2f(0))) + min(max(u.x, u.y), 0.0) - r; } // столбик
      let q = abs(v) - hs + r;
      return length(max(q, vec3f(0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
    }
    case 1 {
      let f = P[12]; let q = p.xy - finderC(k);
      let ring = extr(max(rr2(q, 3.48, 1.9), -rr2(q, 2.5, 1.15)), p.z - f.z - f.y * 0.5, f.y * 0.5, 0.2);
      let hi = f.y + P[13].w;
      return min(ring, extr(rr2(q, 1.5, 0.75), p.z - f.z - hi * 0.5, hi * 0.5, 0.3));
    }
    case 2 { let b = badgeParts(badgeLocal(p)); return min(b.x, min(b.y, b.z)) * P[14].w * 0.92; }
    case 3 { let th = P[10].w; return extr(rr2(p.xy, P[1].y, 3.4), p.z + th, th, P[10].z); }
    case 4 { let d = rr2(p.xy, P[1].y + P[18].x, 3.4 + P[18].x); return length(vec2f(d, p.z - P[18].y)) - P[17].y; }
    default { return FAR; }
  }
}
fn grad(id: i32, k: i32, p: vec3f) -> vec3f {
  let e = vec2f(1, -1) * select(0.004, 0.035, id == 2);
  return normalize(e.xyy * map(id, k, p + e.xyy) + e.yyx * map(id, k, p + e.yyx) + e.yxy * map(id, k, p + e.yxy) + e.xxx * map(id, k, p + e.xxx));
}
fn box(ro: vec3f, inv: vec3f, lo: vec3f, hi: vec3f) -> vec2f {
  let a = (lo - ro) * inv; let b = (hi - ro) * inv; let mn = min(a, b); let mx = max(a, b);
  return vec2f(max(max(mn.x, mn.y), mn.z), min(min(mx.x, mx.y), mx.z));
}
fn march(id: i32, k: i32, ro: vec3f, rd: vec3f, r: vec2f, tmax: f32) -> f32 {
  var t = max(r.x, 0.0); let e = min(r.y, tmax);
  if (t > e) { return FAR; }
  for (var i = 0; i < 90; i++) {
    let d = map(id, k, ro + rd * t);
    if (d < EPS) { return t; }
    t += d; if (t > e) { return FAR; }
  }
  return FAR;
}
fn hue(x: f32) -> vec3f {
  let a = P[35].xyz; let b = P[36].xyz; let c = P[37].xyz; let f = fract(x) * 3.0;
  if (f < 1.0) { return mix(a, b, smoothstep(0.0, 1.0, f)); }
  if (f < 2.0) { return mix(b, c, smoothstep(0.0, 1.0, f - 1.0)); }
  return mix(c, a, smoothstep(0.0, 1.0, f - 2.0));
}
fn tubeCol(p: vec2f) -> vec3f { return hue(atan2(p.y, p.x) / (2.0 * PI) + P[17].w) * P[17].z; }
fn toL(v: vec3f) -> vec3f { return vec3f(dot(P[3].xyz, v), dot(P[4].xyz, v), dot(P[5].xyz, v)); }
fn toW(v: vec3f) -> vec3f { return P[3].xyz * v.x + P[4].xyz * v.y + P[5].xyz * v.z; }

fn scene(ro: vec3f, rd: vec3f, tmax: f32) -> Hit {
  var h: Hit; h.t = tmax; h.id = -1;
  // фон
  if (rd.z < 0.0) { let t = (P[2].w - ro.z) / rd.z; if (t > 0.0 && t < h.t) { h.t = t; h.id = 5; h.n = vec3f(0, 0, 1); } }
  for (var i = 0; i < i32(P[34].x); i++) {
    let s = P[40 + i * 2]; let oc = ro - s.xyz; let b = dot(oc, rd); let q = oc - b * rd; let d = s.w * s.w - dot(q, q);
    if (d > 0.0) { let sq = sqrt(d); var t = -b - sq; if (t < 0.0) { t = -b + sq; } if (t > 0.001 && t < h.t) { h.t = t; h.id = 6; h.k = i; } }
  }
  let o = toL(ro - P[6].xyz); let d0 = toL(rd);
  let d = select(d0, vec3f(1e-7), abs(d0) < vec3f(1e-7)); let inv = 1.0 / d;
  let hp = P[1].y; let ext = hp + select(0.0, P[18].x + P[17].y + 0.1, P[17].x > 0.5); let mz = P[34].w;
  let bb = box(o, inv, vec3f(-ext, -ext, -2.0 * P[10].w - 0.1), vec3f(ext, ext, max(mz, P[14].y + 5.2 * P[14].w * P[14].x)));
  if (bb.x < bb.y && bb.y > 0.0 && bb.x < h.t) {
    // плита
    if (!(o.z > 0.0 && d.z >= 0.0)) {
      var done = false;
      if (o.z > 0.0) { let t = -o.z * inv.z; let p = o + d * t; if (rr2(p.xy, hp, 3.4) < -P[10].z) { done = true; if (t < h.t) { h.t = t; h.id = 3; h.k = -1; } } }
      if (!done) { let t = march(3, 0, o, d, box(o, inv, vec3f(-hp, -hp, -2.0 * P[10].w), vec3f(hp, hp, 0)), h.t); if (t < h.t) { h.t = t; h.id = 3; h.k = 0; } }
    }
    let f = P[12];
    for (var k = 0; k < 3; k++) {
      let c = finderC(k); let r = box(o, inv, vec3f(c - 3.5, f.z), vec3f(c + 3.5, f.z + f.y + max(P[13].w, 0.0)));
      if (r.x < r.y && r.y > 0.0) { let t = march(1, k, o, d, r, h.t); if (t < h.t) { h.t = t; h.id = 1; h.k = k; } }
    }
    if (P[14].x > 0.5) { let s = 5.2 * P[14].w; let c = vec3f(0, 0, P[14].y); let r = box(o, inv, c - s, c + s);
      if (r.x < r.y && r.y > 0.0) { let t = march(2, 0, o, d, r, h.t); if (t < h.t) { h.t = t; h.id = 2; } } }
    if (P[17].x > 0.5) { let zz = vec2f(P[18].y - P[17].y, P[18].y + P[17].y); let r = box(o, inv, vec3f(-ext, -ext, zz.x), vec3f(ext, ext, zz.y));
      if (r.x < r.y && r.y > 0.0) { let t = march(4, 0, o, d, r, h.t); if (t < h.t) { h.t = t; h.id = 4; } } }
    // модули: обход сетки
    let N = i32(P[1].x); let h2 = P[1].x * 0.5; let r = box(o, inv, vec3f(-h2, -h2, 0), vec3f(h2, h2, mz));
    if (r.x < r.y && r.y > 0.0) {
      var t = max(r.x, 0.0); let g0 = vec2f(o.x + h2, h2 - o.y); let gd = vec2f(d.x, -d.y); let gi = 1.0 / gd;
      let gp = clamp(g0 + gd * (t + 1e-4), vec2f(0), vec2f(f32(N) - 0.001)); var c = vec2i(floor(gp)); let st = vec2i(sign(gd));
      var nx = (vec2f(c) + max(vec2f(st), vec2f(0)) - g0) * gi; let dt = abs(gi);
      for (var i = 0; i < 80; i++) {
        if (t > min(r.y, h.t)) { break; }
        let idx = c.y * N + c.x; let m = C[idx * 2];
        if (m.w > 0.5) {
          let cx = f32(c.x) - h2 + 0.5; let cy = h2 - f32(c.y) - 0.5;
          let rb = box(o, inv, vec3f(cx - m.z, cy - m.z, m.x), vec3f(cx + m.z, cy + m.z, m.x + m.y));
          if (rb.x < rb.y && rb.y > 0.0) { let tt = march(0, idx, o, d, rb, h.t); if (tt < h.t) { h.t = tt; h.id = 0; h.k = idx; break; } }
        }
        if (nx.x < nx.y) { t = nx.x; nx.x += dt.x; c.x += st.x; } else { t = nx.y; nx.y += dt.y; c.y += st.y; }
        if (c.x < 0 || c.y < 0 || c.x >= N || c.y >= N) { break; }
      }
    }
  }
  return h;
}
fn texel(x: i32, y: i32) -> vec4f { let c = clamp(vec2i(x, y), vec2i(0), vec2i(255)); let v = unpack4x8unorm(L[c.y * 256 + c.x]); return vec4f(pow(v.xyz, vec3f(2.2)), v.w); }
fn logoCol(p: vec3f, base: vec3f) -> vec3f {
  let x = select(-p.x, p.x, p.z >= 0.0); let q = vec2f(x, -p.y) / P[63].xy; if (P[60].x > 0.0 && max(abs(q.x), abs(q.y)) > 1.0) { return base; }
  let u = (q * 0.5 + 0.5) * 256.0 - 0.5; let i = vec2i(floor(u)); let f = u - floor(u);
  let c = mix(mix(texel(i.x, i.y), texel(i.x + 1, i.y), f.x), mix(texel(i.x, i.y + 1), texel(i.x + 1, i.y + 1), f.x), f.y);
  return mix(base, c.xyz, c.w);
}
// Светящиеся окна на стенах башен; крыши тёмные, поэтому код читается
fn windows(k: i32, p: vec3f) -> vec3f {
  let n = grad(0, k, p); if (abs(n.z) > 0.35) { return vec3f(0); }
  let u = select(p.x, p.y, abs(n.x) > abs(n.y)) + P[1].x * 0.5; let c = vec2f(u * 3.0, p.z * 3.4); let f = fract(c);
  if (f.x < 0.24 || f.x > 0.76 || f.y < 0.25 || f.y > 0.8) { return vec3f(0); }
  let r = fract(sin(dot(vec3f(floor(c), f32(k)), vec3f(12.9898, 78.233, 37.719))) * 43758.547);
  return select(vec3f(0), mix(vec3f(1.0, 0.55, 0.16), vec3f(1.0, 0.8, 0.5), r) * 2.6, r > 0.38);
}
fn shade(hh: Hit, ro: vec3f, rd: vec3f) -> Hit {
  var h = hh; let pw = ro + rd * h.t; let p = toL(pw - P[6].xyz);
  if (h.id == 5) {
    let q = length(pw.xy - vec2f(-0.25, 0.35) * P[1].y) / (P[1].y * 2.3); h.col = mix(P[7].xyz, P[8].xyz, smoothstep(0.0, 1.0, q)); h.rough = P[7].w; h.metal = 0.0;
  } else if (h.id == 6) {
    let s = P[41 + h.k * 2]; h.n = (pw - P[40 + h.k * 2].xyz) / P[40 + h.k * 2].w; h.col = s.xyz; h.rough = 0.12;
    if (s.w > 2.5) { h.rough = 0.85; } else if (s.w > 1.5) { h.trans = 1.0; h.rough = 0.0; } else if (s.w > 0.5) { h.metal = 1.0; }
  } else if (h.id == 3 && h.k < 0) { h.n = toW(vec3f(0, 0, 1)); h.col = P[9].xyz; h.rough = P[9].w; h.metal = P[10].x; h.emis = P[9].xyz * P[10].y; }
  else {
    h.n = toW(grad(h.id, max(h.k, 0), p));
    switch h.id {
      case 0 { h.col = C[h.k * 2 + 1].xyz; h.rough = P[19].x; h.metal = P[19].y; h.trans = P[19].z; if (P[18].w > 0.5) { h.emis = windows(h.k, p); } }
      case 1 { let q = p.xy - finderC(h.k); h.col = select(P[11].xyz, P[13].xyz, max(abs(q.x), abs(q.y)) < 1.9); h.rough = P[11].w; h.metal = P[12].x; h.trans = P[12].w; }
      case 2 { let b = badgeParts(badgeLocal(p)); h.rough = P[15].w; h.metal = P[16].y; h.col = P[15].xyz; if (min(b.y, b.z) < b.x) { h.metal = 0.0; h.col = select(P[61].xyz, P[62].xyz, b.z < b.y); }
        if (P[63].z > 0.5) { h.metal = 0.0; h.col = logoCol(badgeLocal(p), h.col); } }
      case 3 { h.col = P[9].xyz; h.rough = P[9].w; h.metal = P[10].x; }
      default { h.emis = tubeCol(p.xy); }
    }
  }
  return h;
}
fn env(d: vec3f, spec: bool) -> vec3f {
  var c = mix(P[21].xyz, P[20].xyz, d.y * 0.5 + 0.5);
  if (spec) {
    for (var i = 0; i < 3; i++) { let k = P[22 + i]; c += P[25 + i].xyz * smoothstep(k.w - 0.012, k.w + 0.012, dot(d, k.xyz)); }
    for (var i = 0; i < 2; i++) { let a = P[28 + i * 3]; let u = P[29 + i * 3]; let z = dot(d, a.xyz);
      if (z > 0.0) { let s = cross(a.xyz, u.xyz); let q = abs(vec2f(dot(d, s), dot(d, u.xyz)) / z); c += P[30 + i * 3].xyz * (1.0 - smoothstep(a.w * 0.8, a.w, q.x)) * (1.0 - smoothstep(u.w * 0.85, u.w, q.y)); } }
  }
  return c;
}
fn basis(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a; return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n); }
fn ggx(v: vec3f, n: vec3f, rough: f32) -> vec3f {
  let a = max(rough * rough, 0.0004); let B = basis(n); let ve = vec3f(dot(v, B[0]), dot(v, B[1]), dot(v, B[2]));
  let vh = normalize(vec3f(a * ve.xy, ve.z)); let phi = 2.0 * PI * rnd(); let z = (1.0 - rnd()) * (1.0 + vh.z) - vh.z; let s = sqrt(clamp(1.0 - z * z, 0.0, 1.0));
  let hh = vec3f(s * cos(phi), s * sin(phi), z) + vh; let hn = normalize(vec3f(a * hh.xy, max(hh.z, 1e-4)));
  return B * hn;
}
fn vis(ro: vec3f, rd: vec3f, tmax: f32) -> vec3f {
  var o = ro; var tm = tmax; var c = vec3f(1);
  for (var i = 0; i < 5; i++) {
    let h = scene(o, rd, tm); if (h.id < 0 || h.id == 4) { return c; }
    if (h.id == 0 && P[19].z > 0.5) { c *= sqrt(C[h.k * 2 + 1].xyz) * 0.95; }
    else if (h.id == 1 && P[12].w > 0.5) { c *= sqrt(P[11].xyz) * 0.95; }
    else if (h.id == 6 && abs(P[41 + h.k * 2].w - 2.0) < 0.5) { c *= 0.97; }
    else { return vec3f(0); }
    let s = select(0.35, 0.05, h.id == 6); o += rd * (h.t + s); tm -= h.t + s;
  }
  return vec3f(0);
}
fn direct(p: vec3f, n: vec3f) -> vec3f {
  var L = vec3f(0);
  for (var i = 0; i < 3; i++) {
    let k = P[22 + i]; let e = P[25 + i].xyz; if (e.x + e.y + e.z <= 0.0) { continue; }
    let z = 1.0 - sq(4 + i * 2) * (1.0 - k.w); let ph = 2.0 * PI * sq(5 + i * 2); let s = sqrt(max(1.0 - z * z, 0.0));
    let d = basis(k.xyz) * vec3f(s * cos(ph), s * sin(ph), z); let c = dot(n, d);
    if (c > 0.0) { L += e * c * 2.0 * (1.0 - k.w) * vis(p, d, FAR); }
  }
  if (P[17].x > 0.5) {
    let H = P[1].y + P[18].x; let R = 3.4 + P[18].x; let a = 2.0 * (H - R); let arc = PI * R * 0.5; let len = 4.0 * (a + arc);
    let s = rnd() * 4.0; let side = floor(s); let u = fract(s) * (a + arc); var q: vec2f; var tg: vec2f;
    if (u < a) { q = vec2f(H, u - a * 0.5); tg = vec2f(0, 1); } else { let f = (u - a) / R; q = vec2f(H - R + R * cos(f), H - R + R * sin(f)); tg = vec2f(-sin(f), cos(f)); }
    let r = side * PI * 0.5; let m = mat2x2f(cos(r), sin(r), -sin(r), cos(r)); q = m * q; tg = m * tg;
    let w = toW(vec3f(q, P[18].y)) + P[6].xyz - p; let d2 = max(dot(w, w), 0.5); let dl = sqrt(d2); let d = w / dl; let c = dot(n, d);
    if (c > 0.0) { let st = length(cross(d, toW(vec3f(tg, 0)))); L += tubeCol(q) * 2.0 * P[17].y * len * st * c / (d2 * PI) * vis(p, d, dl - P[17].y * 1.6); }
  }
  return L;
}
struct Path { L: vec3f, a: f32 };
fn trace(ro0: vec3f, rd0: vec3f) -> Path {
  var ro = ro0; var rd = rd0; var T = vec3f(1); var L = vec3f(0); var spec = true; var a = 1.0; var straight = true;
  for (var b = 0; b < 9; b++) {
    var h = scene(ro, rd, FAR);
    if (h.id < 0) { L += T * env(rd, spec); break; }
    if (straight && h.id == 5 && P[1].w > 0.5) { a = 0.0; break; }
    h = shade(h, ro, rd); let p = ro + rd * h.t; var n = h.n;
    if (b == 0) { gA += h.col + min(h.emis, vec3f(2)); gN += vec4f(n, f32(h.id)); }
    if (h.id == 4) { if (spec) { L += T * mix(h.emis, vec3f(dot(h.emis, vec3f(0.333)) * 1.6), 0.25); } break; }
    L += T * h.emis;
    if (h.id != 6 || h.trans < 0.5) { straight = false; }
    if (h.trans > 0.5) {
      let c = clamp(abs(dot(rd, n)), 0.0, 1.0); let F = 0.045 + 0.955 * pow(1.0 - c, 5.0);
      if (h.id == 6) { // мыльный пузырь
        if (rnd() < min(F * 1.6, 1.0)) { T *= mix(vec3f(1), 0.5 + 0.5 * cos(6.28 * (c * 1.3 + vec3f(0.0, 0.33, 0.67))), 0.55) * 1.2; rd = reflect(rd, n); ro = p + rd * 0.004; } else { ro = p + rd * 0.004; T *= h.col; spec = true; continue; }
        straight = false; spec = true; continue;
      }
      if (rnd() < F) { rd = reflect(rd, n); ro = p + n * 0.004; spec = true; continue; }
      var q = toL(p - P[6].xyz); var d = refract(toL(rd), toL(n), 1.0 / 1.5); q += d * 0.006; let ab = -log(max(h.col, vec3f(0.002)));
      var out = false;
      for (var i = 0; i < 6; i++) {
        var t = 0.0; for (var j = 0; j < 50; j++) { let m = -map(h.id, h.k, q + d * t); if (m < EPS) { break; } t += m; }
        T *= exp(-ab * t * 0.8); q += d * t; let g = grad(h.id, h.k, q); let r = refract(d, -g, 1.5);
        if (dot(r, r) > 0.0) { d = r; q += g * 0.006; out = true; break; }
        d = reflect(d, -g); q -= g * 0.006;
      }
      if (!out) { break; }
      ro = toW(q) + P[6].xyz; rd = toW(d); spec = true; continue;
    }
    if (dot(n, rd) > 0.0) { n = -n; }
    let hv = ggx(-rd, n, h.rough); let c = clamp(-dot(rd, hv), 0.0, 1.0); let f5 = pow(1.0 - c, 5.0);
    if (h.metal > 0.5) { T *= h.col + (1.0 - h.col) * f5; rd = reflect(rd, hv); if (dot(rd, n) <= 0.0) { break; } ro = p + n * 0.004; spec = true; }
    else {
      let gl = 1.0 - h.rough * 0.75; let F = (0.045 + 0.955 * f5) * gl; let pr = clamp(F, 0.08, 0.95);
      if (rnd() < pr) { T *= F / pr; rd = reflect(rd, hv); if (dot(rd, n) <= 0.0) { break; } ro = p + n * 0.004; spec = true; }
      else {
        T *= h.col * (1.0 - F) / (1.0 - pr); ro = p + n * 0.004; primary = b == 0; L += min(T * direct(ro, n), vec3f(select(4.0, 14.0, b == 0)));
        let z = rnd(); let ph = 2.0 * PI * rnd(); let s = sqrt(z); rd = basis(n) * vec3f(s * cos(ph), s * sin(ph), sqrt(1.0 - z)); spec = false;
      }
    }
    if (b > 2) { let q = clamp(max(T.x, max(T.y, T.z)), 0.05, 1.0); if (rnd() > q) { break; } T /= q; }
  }
  return Path(L, a);
}
@compute @workgroup_size(8, 8) fn render(@builtin(global_invocation_id) g0: vec3u) {
  let g = g0 + vec3u(0, u32(P[39].x), 0); // полосами: одна команда не должна занимать видеокарту надолго
  let W = u32(P[0].x); let H = u32(P[0].y); if (g.x >= W || g.y >= H) { return; }
  let i = g.y * W + g.x; pix = i * 2654435769u; seed = i * 1973u + u32(P[0].z) * 9277u + 26699u; _ = rnd(); seed ^= u32(P[0].z) * 0x9E3779B9u; _ = rnd();
  var s = vec4f(0);
  for (var k = 0; k < i32(P[0].w); k++) {
    // фильтр-шатёр
    idx = u32(P[39].z) + u32(k); primary = true; let u = vec2f(0.5 + tent(sq(0)), 0.5 + tent(sq(1))); let q = (vec2f(g.xy) + u - 0.5 * P[0].xy + vec2f(0.0)) / (0.5 * min(P[0].x, P[0].y));
    let foc = P[2].x; let tgt = vec3f(q.x, -q.y, 0) * P[2].y * foc;
    let r = sqrt(sq(2)) * P[2].z; let ph = 2.0 * PI * sq(3); primary = false; let ro = vec3f(r * cos(ph), r * sin(ph), foc);
    let c = trace(ro, normalize(tgt - ro)); let m = max(c.L.x, max(c.L.y, c.L.z)); let L = c.L * min(1.0, 14.0 / max(m, 1e-4));
    if (m == m) { s += vec4f(L, c.a); }
  }
  A[i] += s; G[i * 2] += vec4f(gA, 0); G[i * 2 + 1] += gN;
}
// Шумоподавление в три прохода (A → B → A → B): чем чище вход, тем строже сравнение по яркости,
// поэтому тени и блики остаются, а зерно уходит. Границы держат альбедо и нормаль первого попадания.
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.5, 0.2)); }
fn src(j: i32, back: bool) -> vec4f { if (back) { return B[j]; } return A[j]; }
fn dn(p: vec2i, back: bool, radius: f32, kc: f32, count: i32) -> vec4f {
  let W = i32(P[0].x); let H = i32(P[0].y); let n = P[38].x; let i = p.y * W + p.x; let ga = G[i * 2].xyz / n; let gn = G[i * 2 + 1] / n;
  // опорная яркость — среднее по похожим соседям 3×3, а не один зашумлённый пиксель
  var g = 0.0; var gw = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = clamp(p + vec2i(x, y), vec2i(0), vec2i(W - 1, H - 1)); let j = q.y * W + q.x; let da = G[j * 2].xyz / n - ga; let d4 = G[j * 2 + 1] / n - gn;
    let e = exp(-dot(da, da) * 600.0 - dot(d4, d4) * 40.0); g += lum(src(j, back).xyz / n) * e; gw += e; } }
  let l0 = g / gw + 0.03; var s = vec4f(0); var w = 0.0; let R = min(P[0].x, P[0].y) * radius; let rot = rnd() * 6.283;
  for (var k = 0; k <= count; k++) {
    let f = sqrt(f32(k) / f32(count)); let an = f32(k) * 2.399963 + rot; let q = p + vec2i(round(f * R * vec2f(cos(an), sin(an))));
    if (q.x < 0 || q.y < 0 || q.x >= W || q.y >= H) { continue; }
    let j = q.y * W + q.x; let v = src(j, back); let da = G[j * 2].xyz / n - ga; let d4 = G[j * 2 + 1] / n - gn; let dc = (lum(v.xyz / n) + 0.03 - l0) / l0;
    let e = exp(-f * f * 1.2 - dot(da, da) * 900.0 - dot(d4, d4) * 60.0 - dc * dc * kc); s += v * e; w += e;
  }
  if (w < 1e-4) { return src(i, back); }
  return s / w;
}
@compute @workgroup_size(8, 8) fn denoise1(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(P[0].x) || g.y >= u32(P[0].y)) { return; } let i = g.y * u32(P[0].x) + g.x; seed = i * 7919u + 17u; _ = rnd();
  B[i] = dn(vec2i(g.xy), false, 0.005, P[38].z * 0.6, 28);
}
@compute @workgroup_size(8, 8) fn denoise2(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(P[0].x) || g.y >= u32(P[0].y)) { return; } let i = g.y * u32(P[0].x) + g.x; seed = i * 6271u + 91u; _ = rnd();
  A[i] = dn(vec2i(g.xy), true, P[38].y, P[38].z * 4.0, 48);
}
@compute @workgroup_size(8, 8) fn denoise3(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(P[0].x) || g.y >= u32(P[0].y)) { return; } let i = g.y * u32(P[0].x) + g.x; seed = i * 3571u + 53u; _ = rnd();
  B[i] = dn(vec2i(g.xy), false, P[38].y * 1.9, P[38].z * 14.0, 48);
}
fn px(p: vec2i) -> vec4f { let q = clamp(p, vec2i(0), vec2i(P[0].xy) - 1); return B[q.y * i32(P[0].x) + q.x] / P[38].x; }
// Khronos PBR Neutral: держит цвета, не выбеливает
fn tone(c0: vec3f) -> vec3f {
  let sc = 0.76; let x = min(c0.x, min(c0.y, c0.z)); let off = select(0.04, x - 6.25 * x * x, x < 0.08); var c = c0 - off; let pk = max(c.x, max(c.y, c.z));
  if (pk < sc) { return c; } let d = 1.0 - sc; let np = 1.0 - d * d / (pk + d - sc); c *= np / pk; let g = 1.0 - 1.0 / (0.15 * (pk - np) + 1.0); return mix(c, vec3f(np), g);
}
@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) g: vec3u) {
  let W = u32(P[0].x); let H = u32(P[0].y); if (g.x >= W || g.y >= H) { return; }
  let i = g.y * W + g.x; seed = i * 7919u + 17u; _ = rnd(); let v = px(vec2i(g.xy)); var c = v.xyz; var a = v.w;
  if (P[34].z > 0.0) { // свечение
    var b = vec3f(0); var w = 0.0; let R = min(P[0].x, P[0].y) * 0.075; let ja = rnd() * 6.283; let jr = rnd();
    for (var k = 0; k < 320; k++) { let f = (f32(k) + jr) / 320.0; let an = f32(k) * 2.399963 + ja; let r = f * R; let e = exp(-f * f * 3.5) * f; let s = px(vec2i(vec2f(g.xy) + r * vec2f(cos(an), sin(an)))).xyz; b += min(max(s - 0.95, vec3f(0)), vec3f(4)) * e; w += e; }
    let bl = b / w * P[34].z; c += bl; a = clamp(max(a, max(bl.x, max(bl.y, bl.z))), 0.0, 1.0);
  }
  if (P[1].w > 0.5) { c /= max(a, 1e-3); }
  let key = P[39].y > 0.5;
  c = clamp(tone(c * P[34].y), vec3f(0), vec3f(1)); c = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308));
  c += (rnd() - 0.5) / 255.0; if (key) { c = mix(vec3f(0, 1, 0), c, a); a = 1.0; } if (P[1].w < 0.5) { a = 1.0; }
  O[i] = pack4x8unorm(vec4f(c, a));
}
`;
