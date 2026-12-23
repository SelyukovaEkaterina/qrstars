import { spawn } from "node:child_process";
import { once } from "node:events";
import { create, globals } from "webgpu";
import QRCode from "qrcode";
import { Qr3dRenderer, type Qr3dDesign } from "../../src/lib/qr3d/renderer";
import { qr3dEcc, qr3dSize } from "../../src/lib/qr3d/presets";

Object.assign(globalThis, globals);
export const gpu = create([]);
export const matrixOf = (text: string) => QRCode.create(text, { errorCorrectionLevel: qr3dEcc(text) }).modules as unknown as Qr3dDesign["matrix"];

export type RenderJob = { text: string; style: string; badge: string; format: string; quality: string; background: string; loops: number; motion?: Qr3dDesign["motion"] };

/** Ролик в файл: кадры сразу уходят в ffmpeg, цикл повторяется без пересчёта. */
export async function renderVideo(job: RenderJob, file: string, onProgress: (done: number) => void = () => {}, light?: { spp: number; passes: number }) {
  const s = { ...qr3dSize(job.format, job.quality, job.motion?.speed), ...light }, r = await Qr3dRenderer.create(gpu, s.width, s.height);
  const design = { matrix: matrixOf(job.text), style: job.style, badge: job.badge, background: job.background, motion: job.motion } as Qr3dDesign;
  const gop = `split=${job.loops}${Array.from({ length: job.loops }, (_, i) => `[l${i}]`).join("")};${Array.from({ length: job.loops }, (_, i) => `[l${i}]`).join("")}concat=n=${job.loops}`;
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${s.width}x${s.height}`, "-r", `${s.fps}`, "-i", "-",
    "-filter_complex", `[0]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p${job.loops > 1 ? `,${gop}` : ""}`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", file], { stdio: ["pipe", "inherit", "inherit"] });
  const closed = once(ff, "close");
  try {
    for (let i = 0; i < s.frames; i++) {
      const buf = await r.render(design, i / s.frames, { spp: s.spp, passes: s.passes, shutter: 0.5 / s.frames, seed: 0 });
      if (!ff.stdin.write(buf)) await once(ff.stdin, "drain");
      onProgress((i + 1) / s.frames);
    }
    ff.stdin.end();
    const [code] = await closed;
    if (code !== 0) throw new Error(`ffmpeg ${code}`);
    return r.speed;
  } finally { ff.kill(); r.destroy(); }
}
