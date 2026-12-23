// Воркер очереди 3D-роликов. Env: QR3D_WORKER_SECRET, QR3D_API (по умолчанию https://app.qrstars.ru), QR3D_ONCE=1 — одно задание и выход.
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { gpu, renderVideo, type RenderJob } from "./lib.mts";

const api = process.env.QR3D_API ?? "https://app.qrstars.ru", secret = process.env.QR3D_WORKER_SECRET;
if (!secret) throw new Error("Нужен QR3D_WORKER_SECRET");
const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
const card = `${adapter?.info.description ?? ""} ${adapter?.info.device ?? ""}`;
// llvmpipe — рендер процессором: ролик считался бы часами и мешал соседям по серверу
if (!adapter || /llvmpipe|lavapipe|swiftshader/i.test(card)) throw new Error("Видеокарта не найдена: проверьте /dev/dri и vulkaninfo --summary");
console.log("Видеокарта:", card.trim());
const call = (method: string, path: string, body?: BodyInit, type = "application/json") =>
  fetch(`${api}/api/qr3d-worker/${path}`, { method, body, headers: { Authorization: `Bearer ${secret}`, "Content-Type": type }, signal: AbortSignal.timeout(120_000) });
/** Проб меньше, чем в браузере: на N150 это в 2,7 раза быстрее, разница — лёгкая рябь на кромках. */
const LIGHT = { spp: 24, passes: 3 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

for (;;) {
  let job: { id: string; params: RenderJob } | null = null;
  try {
    const r = await call("POST", "claim");
    if (r.status === 200) job = await r.json();
    else if (r.status !== 204) console.error("claim", r.status);
  } catch (e) { console.error("Нет связи:", (e as Error).message); }
  if (!job) { await sleep(5000); continue; }

  const file = `${tmpdir()}/qr3d-${job.id}.mp4`, t0 = Date.now(); let last = 0;
  try {
    await renderVideo(job.params, file, (p) => {
      if (Date.now() - last < 3000) return;
      last = Date.now(); void call("PATCH", `jobs/${job!.id}`, JSON.stringify({ progress: p * 0.97 })).catch(() => {});
    }, LIGHT);
    const up = await call("PUT", `jobs/${job.id}`, await readFile(file), "video/mp4");
    console.log(job.id, job.params.style, job.params.format, `${Math.round((Date.now() - t0) / 1000)} с`, up.status);
  } catch (e) {
    console.error(job.id, "не получилось:", (e as Error).message);
    await call("PATCH", `jobs/${job.id}`, JSON.stringify({ failed: true })).catch(() => {});
  } finally { await rm(file, { force: true }); }
  if (process.env.QR3D_ONCE) process.exit(0);
}
