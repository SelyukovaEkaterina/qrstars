// Кадры для проверки глазами и декодером: npx tsx still.mts <папка> <качество> <стили|all> <значки|all> <t,t> [текст] [green] [движение JSON] [логотип.png] [tile|shape]
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { gpu, matrixOf } from "./lib.mts";
import { Qr3dRenderer } from "../../src/lib/qr3d/renderer";
import { QR3D_STYLES } from "../../src/lib/qr3d/styles";
import { QR3D_BADGES } from "../../src/lib/qr3d/badges";
import { parseQr3dMotion } from "../../src/lib/qr3d/motion";
import { buildQr3dLogo, defaultLogoMode, describeLogo } from "../../src/lib/qr3d/logo";
import { qr3dSize } from "../../src/lib/qr3d/presets";
const [dir, q, st, bd, ts, text = "https://qrstars.ru", bg = "studio", motion = "{}", logoFile = "", mode = ""] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const s = qr3dSize("square", q), r = await Qr3dRenderer.create(gpu, s.width, s.height), matrix = matrixOf(text);
const logoOf = (file: string) => {
  const [w, h] = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]).stdout.toString().trim().split(",").map(Number);
  const px = spawnSync("ffmpeg", ["-loglevel", "error", "-i", file, "-vf", "scale=256:256", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 20 }).stdout;
  const src = describeLogo(new Uint8ClampedArray(px), w / h);
  return buildQr3dLogo(src, (mode || defaultLogoMode(src)) as "tile" | "shape");
};
const logo = logoFile ? logoOf(logoFile) : null, move = parseQr3dMotion(JSON.parse(motion));
if (!move) throw new Error("Неизвестное движение");
for (const style of st === "all" ? QR3D_STYLES.map((x) => x.id) : st.split(",")) for (const badge of bd === "all" ? QR3D_BADGES.map((x) => x.id) : bd.split(",")) for (const t of ts.split(",").map(Number)) {
  const t0 = performance.now(), buf = await r.render({ matrix, style, badge, background: bg, motion: move, logo } as never, t, { spp: s.spp, passes: s.passes, shutter: 0.5 / s.frames, seed: 3 });
  const f = `${dir}/${style}-${badge}-${t}.png`, ms = Math.round(performance.now() - t0);
  spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${s.width}x${s.height}`, "-i", "-", f], { input: buf });
  console.log(f, `${ms} мс`);
}
process.exit(0);
