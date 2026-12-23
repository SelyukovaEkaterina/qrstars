import type { Qr3dMotion } from "./motion";

/** Клиент очереди серверного рендера (`/api/public/qr3d/jobs`): когда устройство не тянет WebGPU. */
export type Qr3dJobView = { id: string; status: "QUEUED" | "RUNNING" | "DONE" | "FAILED"; progress: number; ahead: number; url: string | null };
export type Qr3dRemoteParams = { text: string; style: string; badge: string; format: string; background: string; loops: number; motion: Qr3dMotion };
export class Qr3dRemoteError extends Error {
  constructor(message: string, readonly upgrade: boolean) { super(message); }
}
const JOB_KEY = "qrstars_qr3d_job_v1";
/** Незаконченное задание: очередь может быть долгой, страницу успеют обновить. */
export const savedQr3dJob = () => { try { return localStorage.getItem(JOB_KEY); } catch { return null; } };
export const saveQr3dJob = (id: string | null) => { try { if (id) localStorage.setItem(JOB_KEY, id); else localStorage.removeItem(JOB_KEY); } catch { /* приватный режим */ } };

export async function qr3dServerAvailable(api: string): Promise<boolean> {
  try { return ((await (await fetch(`${api}/api/public/qr3d/jobs`)).json()) as { available?: boolean }).available === true; } catch { return false; }
}
export async function submitQr3dJob(api: string, params: Qr3dRemoteParams): Promise<Qr3dJobView> {
  const r = await fetch(`${api}/api/public/qr3d/jobs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Qr3dRemoteError(d.error ?? "Сервер не ответил. Попробуйте ещё раз.", d.upgradeRequired === "PRO");
  saveQr3dJob(d.id);
  return d;
}
/** Ждёт ролик; обрывы связи переживает. Возвращает адрес MP4. */
export async function waitQr3dJob(api: string, id: string, onState: (j: Qr3dJobView) => void, signal: AbortSignal): Promise<string> {
  for (;;) {
    signal.throwIfAborted();
    const r = await fetch(`${api}/api/public/qr3d/jobs/${id}`, { signal }).catch((e) => { if (signal.aborted) throw e; return null; });
    if (r?.status === 404) { saveQr3dJob(null); throw new Qr3dRemoteError("Ролик уже удалён: храним сутки.", false); }
    if (r?.ok) {
      const j = (await r.json()) as Qr3dJobView;
      onState(j);
      if (j.status === "DONE" && j.url) { saveQr3dJob(null); return `${api}${j.url}`; }
      if (j.status === "FAILED") { saveQr3dJob(null); throw new Qr3dRemoteError("Не получилось собрать ролик. Попробуйте ещё раз.", false); }
    }
    await new Promise((res) => setTimeout(res, 4000));
  }
}
export function qr3dJobText(j: Qr3dJobView): string {
  if (j.status === "QUEUED") return j.ahead > 0 ? `В очереди: перед вами ${j.ahead}` : "Вы следующий в очереди";
  return `Рендерим на сервере: ${Math.round(j.progress * 100)}%`;
}
