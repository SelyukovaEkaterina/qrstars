/* eslint-disable @typescript-eslint/no-explicit-any -- WebGPU и WebCodecs есть не во всех версиях lib.dom */
/** Браузерная часть 3D-кода: живое превью, прогноз времени и сборка MP4. Без React — общая для лендинга и кабинета. */
import { Qr3dRenderer, type Qr3dDesign } from "./renderer";
import { muxMp4, type Mp4Sample } from "./mp4";
import { qr3dSpeed } from "./motion";
import { qr3dSize } from "./presets";

/** `gpu` — нет WebGPU, `codec` — нечем собрать MP4 (H.264). */
export type Qr3dSupport = "ok" | "gpu" | "codec";
export type Qr3dExport = { format: string; quality: string; loops: number };

const avcConfig = (e: Qr3dExport) => {
  const s = qr3dSize(e.format, e.quality);
  // High 4.2: до 1080×1920 при 30 к/с
  return { codec: "avc1.64002a", width: s.width, height: s.height, bitrate: s.bitrate, framerate: s.fps, latencyMode: "quality", avc: { format: "avc" } };
};

export async function qr3dSupport(): Promise<Qr3dSupport> {
  try {
    const a = await (navigator as any).gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (!a || a.info?.isFallbackAdapter || a.isFallbackAdapter) return "gpu";
    const VE = (globalThis as any).VideoEncoder;
    if (!VE) return "codec";
    const r = await VE.isConfigSupported(avcConfig({ format: "vertical", quality: "hd", loops: 1 }));
    return r.supported ? "ok" : "codec";
  } catch { return "gpu"; }
}

/** RGBA → I420 BT.709: преобразование браузера плавает между 601 и 709, цвета «уезжают». */
export function rgbaToI420(px: Uint8Array, w: number, h: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(w * h * 1.5), u0 = w * h, v0 = u0 + (w * h) / 4;
  for (let i = 0, j = 0; i < w * h; i++, j += 4) out[i] = 16.5 + 0.18259 * px[j] + 0.61423 * px[j + 1] + 0.06201 * px[j + 2];
  for (let y = 0, k = 0; y < h; y += 2) for (let x = 0; x < w; x += 2, k++) {
    const a = (y * w + x) * 4, b = a + w * 4;
    const r = (px[a] + px[a + 4] + px[b] + px[b + 4]) / 4, g = (px[a + 1] + px[a + 5] + px[b + 1] + px[b + 5]) / 4, bl = (px[a + 2] + px[a + 6] + px[b + 2] + px[b + 6]) / 4;
    out[u0 + k] = 128.5 - 0.10064 * r - 0.33857 * g + 0.43922 * bl;
    out[v0 + k] = 128.5 + 0.43922 * r - 0.39894 * g - 0.04027 * bl;
  }
  return out;
}

const PREVIEW = { frames: 72, stepMs: 1000 / 24, laps: 8 };
/** Проб на пиксель: быстрая карта успевает вдвое больше почти без ожидания. */
const BOOST_SEC = 45;

export class Qr3dSession {
  private design: Qr3dDesign | null = null;
  private paused = false;
  private version = 0;
  private alive = true;
  private visible = true;
  private idle: Promise<void> = Promise.resolve();
  private io: IntersectionObserver;

  private constructor(private canvas: HTMLCanvasElement, private r: Qr3dRenderer) {
    canvas.width = r.width; canvas.height = r.height;
    this.io = new IntersectionObserver((e) => { this.visible = e[e.length - 1].isIntersecting; });
    this.io.observe(canvas);
    this.idle = this.loop();
  }
  /** 72 кадра в памяти: 480 px — около 100 МБ, на телефоне 320 px — 45 МБ. */
  static async start(canvas: HTMLCanvasElement, size = window.matchMedia("(pointer: coarse)").matches ? 320 : 480): Promise<Qr3dSession> {
    return new Qr3dSession(canvas, await Qr3dRenderer.create((navigator as any).gpu, size, size));
  }
  setDesign(d: Qr3dDesign | null) { this.design = d; this.version++; }
  stop() { this.alive = false; this.io.disconnect(); void this.idle.finally(() => this.r.destroy()); }

  /**
   * Превью. Кадры цикла копятся в памяти: каждый круг добавляет пробы, картинка очищается от шума,
   * а после LAPS кругов крутится из памяти, и видеокарта отдыхает. На слабой видеокарте сначала
   * показываем один чистый кадр, а движение включаем, когда посчитан весь цикл.
   */
  private async loop() {
    const ctx = this.canvas.getContext("2d")!, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches, { width: w, height: h } = this.r;
    const count = reduce ? 1 : PREVIEW.frames, acc = Array.from({ length: count }, () => ({ sum: null as Uint16Array | null, n: 0 }));
    const img = new ImageData(w, h);
    let v = -1, t0 = 0, shown = -1, spp = 12, slow = false;
    const show = (i: number) => {
      const { sum, n } = acc[i]; if (!sum || !n) return;
      for (let a = 0, b = 0; a < img.data.length; a += 4, b += 3) { img.data[a] = sum[b] / n; img.data[a + 1] = sum[b + 1] / n; img.data[a + 2] = sum[b + 2] / n; img.data[a + 3] = 255; }
      ctx.putImageData(img, 0, 0);
    };
    while (this.alive) {
      if (!this.design || this.paused || !this.visible || document.hidden) { await wait(120); continue; }
      if (v !== this.version) { v = this.version; acc.forEach((f) => { f.n = 0; }); shown = -1; if (!slow) t0 ||= performance.now(); }
      const step = PREVIEW.stepMs * qr3dSpeed(this.design.motion?.speed), start = performance.now(), full = acc.every((f) => f.n > 0), play = !slow || full;
      const now = play ? Math.floor((start - t0) / step) % count : 0;
      // слабая карта досчитывает цикл по порядку, быстрая чистит тот кадр, который сейчас на экране
      const todo = slow ? acc.findIndex((f, i) => f.n < (i === 0 ? 3 : 1)) : acc[now].n < PREVIEW.laps ? now : -1;
      if (todo < 0) {
        if (shown !== now) { show(now); shown = now; }
        await wait(Math.max(4, step - (performance.now() - start)));
        continue;
      }
      try {
        const f = acc[todo], px = await this.r.render(this.design, todo / count, { spp: slow ? 24 : spp, passes: 2, shutter: 0.5 / count, seed: f.n });
        if (!this.alive) return;
        if (v !== this.version) continue;
        f.sum ??= new Uint16Array(w * h * 3);
        for (let a = 0, b = 0; a < px.length; a += 4, b += 3) for (let c = 0; c < 3; c++) f.sum[b + c] = (f.n ? f.sum[b + c] : 0) + px[a + c];
        f.n++;
        if (!slow || todo === 0) { show(todo); shown = todo; }
        const ms = performance.now() - start;
        if (!slow) {
          // проб столько, сколько карта успевает за шаг анимации
          spp = Math.max(8, Math.min(64, Math.round((spp * Math.max(0.5, Math.min(1.6, (step * 0.75) / ms))) / 2) * 2));
          if (f.n > 0 && spp === 8 && ms > 110) slow = true;
        } else if (full) t0 ||= start;
      } catch { if (this.r.lost) return; await wait(500); }
      await wait(slow ? 8 : Math.max(2, step - (performance.now() - start)));
    }
  }

  /** Сколько секунд займёт ролик на этом устройстве; `null` — ещё не измерили. */
  estimateSec(e: Qr3dExport): number | null {
    if (!this.r.speed) return null;
    const s = qr3dSize(e.format, e.quality, this.design?.motion?.speed);
    return (s.width * s.height * this.spp(e) * s.frames) / this.r.speed / 1000;
  }
  private spp(e: Qr3dExport): number {
    const s = qr3dSize(e.format, e.quality, this.design?.motion?.speed), sec = (s.width * s.height * s.spp * s.frames) / (this.r.speed || 1) / 1000;
    return sec * 3 < BOOST_SEC ? s.spp * 3 : sec * 2 < BOOST_SEC ? s.spp * 2 : s.spp;
  }

  async export(e: Qr3dExport, onProgress: (p: { done: number; leftSec: number }) => void, signal: AbortSignal): Promise<{ blob: Blob; frames: ImageData[] }> {
    const design = this.design; if (!design) throw new Error("empty");
    this.paused = true;
    const s = qr3dSize(e.format, e.quality, this.design?.motion?.speed), r = this.r.resized(s.width, s.height), G = globalThis as any;
    const spp = this.spp(e), chunks: Mp4Sample[] = [], frames: ImageData[] = []; let avcC: Uint8Array | null = null, failed: unknown = null;
    const enc = new G.VideoEncoder({
      output: (c: any, meta: any) => {
        const data = new Uint8Array(c.byteLength); c.copyTo(data);
        const d = meta?.decoderConfig?.description;
        if (d && !avcC) avcC = d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
        chunks.push({ data, key: c.type === "key", frame: Math.round((c.timestamp * s.fps) / 1e6) });
      },
      error: (x: unknown) => { failed = x; },
    });
    try {
      enc.configure(avcConfig(e));
      const t0 = performance.now(), every = Math.floor(s.frames / 6);
      for (let i = 0; i < s.frames; i++) {
        const px = await r.render(design, i / s.frames, { spp, passes: s.passes, shutter: 0.5 / s.frames, seed: 0, signal });
        if (failed) throw failed;
        if (i % every === 0) frames.push(new ImageData(new Uint8ClampedArray(px), s.width, s.height));
        const f = new G.VideoFrame(rgbaToI420(px, s.width, s.height), { format: "I420", codedWidth: s.width, codedHeight: s.height, timestamp: Math.round((i * 1e6) / s.fps), duration: Math.round(1e6 / s.fps), colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false } });
        enc.encode(f, { keyFrame: i === 0 }); f.close();
        const done = (i + 1) / s.frames;
        onProgress({ done, leftSec: ((performance.now() - t0) / 1000 / done) * (1 - done) });
      }
      await enc.flush();
      if (failed || !avcC) throw failed ?? new Error("codec");
      const mp4 = muxMp4({ width: s.width, height: s.height, fps: s.fps, avcC, samples: chunks, loops: e.loops });
      return { blob: new Blob([mp4], { type: "video/mp4" }), frames };
    } finally {
      if (enc.state !== "closed") enc.close();
      if (!r.lost) r.destroy();
      this.paused = false; this.version++;
    }
  }
}

/** Читает ли код хотя бы один кадр ролика. jsQR слабее камер телефона на наклоне, поэтому «нет» — повод проверить, а не ошибка. */
export function qr3dReadable(frames: ImageData[], text: string, jsQR: (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null): boolean {
  return frames.some((f) => [1, 0.6, 0.4].some((k) => {
    const c = document.createElement("canvas"); c.width = f.width; c.height = f.height; c.getContext("2d")!.putImageData(f, 0, 0);
    const o = document.createElement("canvas"); o.width = Math.round(f.width * k); o.height = Math.round(f.height * k);
    const x = o.getContext("2d", { willReadFrequently: true })!; x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, o.width, o.height);
    return jsQR(x.getImageData(0, 0, o.width, o.height).data, o.width, o.height)?.data === text;
  }));
}

export function formatQr3dTime(sec: number): string {
  if (sec < 50) return `около ${Math.max(5, Math.ceil(sec / 5) * 5)} сек`;
  return `около ${Math.max(1, Math.round(sec / 60))} мин`;
}
