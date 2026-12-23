/* eslint-disable @typescript-eslint/no-explicit-any -- типов WebGPU нет в lib.dom, а тянуть пакет ради них не хочется */
/** Рендер кадра 3D-кода на WebGPU: браузер (`navigator.gpu`) или Node (пакет `webgpu`, воркер `workers/qr3d`). */
import { QR3D_WGSL } from "./shader";
import { badgeSdf, qr3dBadge, type Qr3dBadgeId } from "./badges";
import { qr3dStyle, hex, type Qr3dStyleId } from "./styles";
import { qr3dFrame, type Qr3dMotion } from "./motion";
import { LOGO_TEX, type Qr3dLogo } from "./logo";

export type Qr3dMatrix = { size: number; get: (row: number, col: number) => number | boolean };
export type Qr3dBackground = "studio" | "green";
export type Qr3dDesign = { matrix: Qr3dMatrix; style: Qr3dStyleId; badge: Qr3dBadgeId; background?: Qr3dBackground; motion?: Qr3dMotion; /** Для значка `custom`. */ logo?: Qr3dLogo | null };
/** Максимум модулей по стороне: длиннее ссылка — слишком мелкий код для видео. */
export const QR3D_MAX_MODULES = 57;

const STORAGE = 0x80, COPY_DST = 8, COPY_SRC = 4, MAP_READ = 1;
/** Сколько одна команда может занимать видеокарту: дольше — подвисает экран, а Windows сбрасывает драйвер. */
const TARGET_MS = 60;

export class Qr3dRenderer {
  private bufs: Record<"P" | "C" | "A" | "O" | "G" | "D" | "B" | "L" | "R", any>;
  private bind: any;
  private rows = 16;
  private badgeLoaded = "";
  /** Лучей (пиксель × проба) в мс — для прогноза времени. */
  speed = 0;
  lost = false;

  private constructor(private dev: any, private pRender: any, private post: any[], private layout: any, readonly width: number, readonly height: number, private ownsDevice: boolean) {
    const mk = (size: number, usage: number) => dev.createBuffer({ size, usage });
    const px = width * height;
    this.bufs = {
      P: mk(64 * 16, STORAGE | COPY_DST), C: mk(QR3D_MAX_MODULES ** 2 * 32, STORAGE | COPY_DST), A: mk(px * 16, STORAGE | COPY_DST),
      O: mk(px * 4, STORAGE | COPY_SRC), G: mk(px * 32, STORAGE | COPY_DST), B: mk(px * 16, STORAGE), D: mk(128 * 128 * 8, STORAGE | COPY_DST), L: mk(LOGO_TEX ** 2 * 4, STORAGE | COPY_DST), R: mk(px * 4, MAP_READ | COPY_DST),
    };
    const b = this.bufs;
    this.bind = dev.createBindGroup({ layout, entries: [b.P, b.C, b.A, b.O, b.G, b.D, b.B, b.L].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    dev.lost.then(() => { this.lost = true; });
  }

  static async create(gpu: any, width: number, height: number): Promise<Qr3dRenderer> {
    const adapter = await gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("no-webgpu");
    const dev = await adapter.requestDevice();
    const shader = dev.createShaderModule({ code: QR3D_WGSL });
    const types = ["read-only-storage", "read-only-storage", "storage", "storage", "storage", "read-only-storage", "storage", "read-only-storage"];
    const layout = dev.createBindGroupLayout({ entries: types.map((type, binding) => ({ binding, visibility: 4, buffer: { type } })) });
    const pl = dev.createPipelineLayout({ bindGroupLayouts: [layout] });
    const pipe = (entryPoint: string) => dev.createComputePipelineAsync({ layout: pl, compute: { module: shader, entryPoint } });
    const [pRender, ...post] = await Promise.all(["render", "denoise1", "denoise2", "denoise3", "resolve"].map(pipe));
    return new Qr3dRenderer(dev, pRender, post, layout, width, height, true);
  }
  /** Второй размер на том же устройстве: без повторной компиляции шейдера. */
  resized(width: number, height: number): Qr3dRenderer {
    const r = new Qr3dRenderer(this.dev, this.pRender, this.post, this.layout, width, height, false);
    r.speed = this.speed;
    return r;
  }
  destroy() {
    Object.values(this.bufs).forEach((b) => b.destroy());
    if (this.ownsDevice) this.dev.destroy();
  }

  private upload(d: Qr3dDesign, time: number, seed: number, spp: number, total: number) {
    const logo = d.badge === "custom" ? d.logo : null, badge = logo?.badge ?? qr3dBadge(d.badge === "custom" ? "none" : d.badge);
    const t = ((time % 1) + 1) % 1, s = qr3dFrame(qr3dStyle(d.style), badge, t, d.motion);
    const N = d.matrix.size, P = new Float32Array(256), C = new Float32Array(N * N * 8);
    const set = (i: number, ...v: (number | number[])[]) => P.set(v.flat(), i * 4);
    const hp = N / 2 + 3, k = hp / 17.5, dist = 95 * k, half = hp * 1.36, green = d.background === "green";
    const [ca, sa, cb, sb, cc, sc] = [Math.cos(s.yaw), Math.sin(s.yaw), Math.cos(s.pitch), Math.sin(s.pitch), Math.cos(s.roll), Math.sin(s.roll)];
    const rot = ([x0, y0, z0]: number[]) => {
      const x = cc * x0 - sc * y0, y1 = sc * x0 + cc * y0, y = cb * y1 - sb * z0, z = sb * y1 + cb * z0;
      return [ca * x + sa * z, y, -sa * x + ca * z];
    };
    set(0, this.width, this.height, seed, spp); set(1, N, hp, t, green ? 1 : 0); set(2, dist, half / dist, 0.35, (s.deep ? -22 : -11) * k);
    set(3, rot([1, 0, 0])); set(4, rot([0, 1, 0])); set(5, rot([0, 0, 1])); set(6, s.pos.map((v) => v * k));
    set(7, s.backdrop[0], s.backdrop[2]); set(8, s.backdrop[1]);
    set(9, s.plate.col, s.plate.rough); set(10, s.plate.metal ?? 0, s.plate.emis ?? 0, 0.35, 0.8);
    const f = s.finder;
    set(11, f.col, f.rough); set(12, f.metal ?? 0, f.h, 0.03, f.trans ?? 0); set(13, f.inner, f.lift);
    // значок растёт вместе с кодом, чтобы закрывать ту же долю модулей
    const bs = Math.min(1.7, N / 29), on = badge.id !== "none", g = s.badge;
    set(14, on ? 1 : 0, g.z * bs, g.rotY, g.s * bs); set(15, g.col ?? hex(badge.color), g.rough); set(16, g.rotX, g.metal ?? 0);
    set(60, badge.tile ?? [0, 0, 0], badge.accent ? 1 : 0); set(61, hex(badge.glyphColor ?? "#f7f7f7")); set(62, hex(badge.accentColor ?? "#ffffff"));
    set(63, logo?.half ?? [1, 1], logo ? 1 : 0, logo ? 0.22 : 0.55);
    set(18, s.tube?.off ?? 0, s.tube?.z ?? 0, { box: 0, pin: 1, brick: 2 }[s.module.shape ?? "box"], s.module.windows ? 1 : 0);
    if (s.tube) { set(17, 1, s.tube.r, s.tube.k, s.tube.hue); s.tube.cols.forEach((c, i) => set(35 + i, c)); }
    set(19, s.module.rough, s.module.metal ?? 0, s.module.trans ?? 0, s.module.round); set(20, s.env[0]); set(21, s.env[1]);
    for (let i = 0; i < 3; i++) { const l = s.lights[i]; if (l) { set(22 + i, l.dir, l.cos); set(25 + i, l.col); } else set(22 + i, 0, 0, 1, 1); }
    s.strips.forEach((l, i) => { set(28 + i * 3, l.dir, l.w); set(29 + i * 3, l.up, l.h); set(30 + i * 3, l.col); });
    s.spheres.forEach((b, i) => { set(40 + i * 2, b.c.map((v) => v * k), b.r * k); set(41 + i * 2, b.col, b.type); });
    let mz = f.h + f.lift + 0.1;
    const wave = 1 / k; // волны считаются в масштабе кода 29×29
    for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) {
      const x = q - (N - 1) / 2, y = (N - 1) / 2 - r;
      const eye = (r < 7 && q < 7) || (r < 7 && q >= N - 7) || (r >= N - 7 && q < 7);
      if (eye || !d.matrix.get(r, q) || (on && Math.abs(x) < badge.clear[0] * bs && Math.abs(y) < badge.clear[1] * bs)) continue;
      const m = s.cell(x * wave, y * wave, Math.hypot(x, y) * wave);
      C.set([0.03 + (m.z ?? 0), m.h, m.w, 1, ...m.col, 0], (r * N + q) * 8);
      mz = Math.max(mz, (m.z ?? 0) + m.h + 0.1);
    }
    set(34, s.spheres.length, s.exposure, green ? 0 : (s.bloom ?? 0), mz);
    // чем меньше проб, тем смелее сглаживание
    set(38, total, total < 80 ? 0.014 : 0.01, Math.max(1, Math.min(6, total / 24))); set(39, 0, green ? 1 : 0, (seed - 1) * spp);
    this.dev.queue.writeBuffer(this.bufs.P, 0, P); this.dev.queue.writeBuffer(this.bufs.C, 0, C);
    const key = logo?.key ?? badge.id;
    if (this.badgeLoaded !== key) {
      this.dev.queue.writeBuffer(this.bufs.D, 0, logo?.sdf ?? badgeSdf(badge));
      if (logo) this.dev.queue.writeBuffer(this.bufs.L, 0, logo.tex);
      this.badgeLoaded = key;
    }
  }
  private dispatch(pipe: any, gy: number) {
    const e = this.dev.createCommandEncoder(), c = e.beginComputePass();
    c.setPipeline(pipe); c.setBindGroup(0, this.bind); c.dispatchWorkgroups(Math.ceil(this.width / 8), gy); c.end();
    this.dev.queue.submit([e.finish()]);
  }

  /** Кадр в RGBA. `seed` — номер круга накопления: в ролике он один на все кадры, иначе узор шума мерцает. `shutter` — доля цикла, за которую размывается движение. */
  async render(d: Qr3dDesign, t: number, o: { spp: number; passes: number; shutter: number; seed: number; signal?: AbortSignal }): Promise<Uint8Array<ArrayBuffer>> {
    if (d.matrix.size > QR3D_MAX_MODULES) throw new Error("too-long");
    const q = this.dev.queue, total = Math.ceil(this.height / 8), per = Math.max(1, Math.round(o.spp / o.passes));
    { const e = this.dev.createCommandEncoder(); e.clearBuffer(this.bufs.A); e.clearBuffer(this.bufs.G); q.submit([e.finish()]); }
    let ms = 0;
    for (let p = 0; p < o.passes; p++) {
      this.upload(d, t + (o.shutter * (p + 0.5)) / o.passes, o.seed * o.passes + p + 1, per, per * o.passes);
      for (let y = 0; y < total;) {
        if (this.lost) throw new Error("device-lost");
        o.signal?.throwIfAborted();
        const rows = Math.min(this.rows, total - y);
        q.writeBuffer(this.bufs.P, 39 * 16, new Float32Array([y * 8]));
        const t0 = performance.now();
        this.dispatch(this.pRender, rows); await q.onSubmittedWorkDone();
        const dt = Math.max(0.3, performance.now() - t0); ms += dt; y += rows;
        this.rows = Math.max(1, Math.min(4096, Math.round(rows * Math.max(0.25, Math.min(2.5, TARGET_MS / dt)))));
      }
    }
    const sp = (this.width * this.height * per * o.passes) / ms;
    this.speed = this.speed ? this.speed * 0.8 + sp * 0.2 : sp;
    for (const p of this.post) this.dispatch(p, total);
    const e = this.dev.createCommandEncoder(); e.copyBufferToBuffer(this.bufs.O, 0, this.bufs.R, 0, this.width * this.height * 4); q.submit([e.finish()]);
    await this.bufs.R.mapAsync(1);
    const out = new Uint8Array(this.bufs.R.getMappedRange().slice(0)) as Uint8Array<ArrayBuffer>;
    this.bufs.R.unmap();
    return out;
  }
}
