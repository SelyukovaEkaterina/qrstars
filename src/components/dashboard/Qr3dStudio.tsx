"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { Download, Loader2, Sparkles } from "lucide-react";
import { PLAN_PRICING, formatRub } from "@/lib/plans";
import { downloadBlob } from "@/lib/qr-animation-export";
import {
  QR3D_BADGES, QR3D_FORMATS, QR3D_LOOPS, QR3D_MAX_MODULES, QR3D_MOTION_DEFAULT, QR3D_MOTION_FIELDS, QR3D_QUALITIES, QR3D_STYLES, Qr3dRemoteError, Qr3dSession, buildQr3dLogo, defaultLogoMode, formatQr3dTime,
  normalizeQr3dText, qr3dEcc, qr3dJobText, qr3dReadable, qr3dServerAvailable, qr3dSupport, readQr3dLogo, savedQr3dJob, submitQr3dJob, waitQr3dJob,
  type Qr3dDesign, type Qr3dLogoMode, type Qr3dLogoSource, type Qr3dMotion, type Qr3dSupport,
} from "@/lib/qr3d";
import { trackEvent, trackMetrikaGoal } from "@/lib/track-event";
import { scanUrlForCode } from "@/lib/utils";

type QrItem = { id: string; code: string; label?: string | null };
type Settings = { style: string; badge: string; format: string; background: string; quality: string; loops: string };
const OWN_LINK = "";

function matrixOf(text: string): Qr3dDesign["matrix"] | null {
  try {
    const m = QRCode.create(text, { errorCorrectionLevel: qr3dEcc(text) }).modules;
    return m.size > QR3D_MAX_MODULES ? null : (m as unknown as Qr3dDesign["matrix"]);
  } catch {
    return null;
  }
}

function Choice({ label, value, options, onChange, disabled }: { label: string; value: string; options: readonly { id: string; label: string; hint?: string }[]; onChange: (id: string) => void; disabled: boolean }) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-2 text-sm font-semibold text-gray-900">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.id} type="button" title={o.hint} aria-pressed={value === o.id} onClick={() => onChange(o.id)}
            className={`min-h-11 rounded-xl border px-3.5 text-sm font-medium transition disabled:opacity-60 ${value === o.id ? "border-indigo-600 bg-indigo-600 text-white" : "border-gray-200 bg-white text-gray-700 hover:border-gray-400"}`}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** «3D QR для видео»: ролики — PRO/«Сеть», на FREE только превью (бесплатный ролик в день — лид-магнит лендинга). Рендер — на устройстве, запасной — очередь на сервере. */
export default function Qr3dStudio({ paid, initialCode }: { paid: boolean; initialCode: string | null }) {
  const [codes, setCodes] = useState<QrItem[]>([]);
  const [code, setCode] = useState(initialCode ?? OWN_LINK);
  const [link, setLink] = useState("");
  const [s, setS] = useState<Settings>({ style: "studio", badge: "play", format: "square", background: "studio", quality: "fast", loops: "1" });
  const [motion, setMotion] = useState<Qr3dMotion>(QR3D_MOTION_DEFAULT);
  const [logoSrc, setLogoSrc] = useState<Qr3dLogoSource | null>(null);
  const [logoMode, setLogoMode] = useState<Qr3dLogoMode>("tile");
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [support, setSupport] = useState<Qr3dSupport | null>(null);
  const [server, setServer] = useState(false);
  const [eta, setEta] = useState<number | null>(null);
  const [progress, setProgress] = useState<{ done: number; text: string } | null>(null);
  const [result, setResult] = useState<{ url: string; blob: Blob | null } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [limit, setLimit] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sessionRef = useRef<Qr3dSession | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const text = code ? scanUrlForCode(code) : normalizeQr3dText(link);
  const matrix = useMemo(() => matrixOf(text || "https://qrstars.ru"), [text]);
  const local = support === "ok";
  const busy = progress !== null;
  const logo = useMemo(() => (logoSrc ? buildQr3dLogo(logoSrc, logoMode) : null), [logoSrc, logoMode]);
  const design = useMemo(
    () => (matrix ? ({ matrix, style: s.style, badge: s.badge, background: s.background, motion, logo } as Qr3dDesign) : null),
    [matrix, s.style, s.badge, s.background, motion, logo],
  );
  const designRef = useRef(design);

  useEffect(() => {
    designRef.current = design;
    if (design) sessionRef.current?.setDesign(design);
  }, [design]);

  useEffect(() => {
    fetch("/api/qrcodes")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!Array.isArray(d?.qrcodes)) return;
        const list = d.qrcodes as QrItem[];
        setCodes(list);
        setCode((c) => (c && !list.some((q) => q.code === c) ? OWN_LINK : c || list[0]?.code || OWN_LINK));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      let sup = await qr3dSupport();
      if (sup !== "gpu" && canvasRef.current && alive) {
        try {
          const session = await Qr3dSession.start(canvasRef.current);
          if (!alive) return session.stop();
          sessionRef.current = session;
          session.setDesign(designRef.current);
        } catch {
          sup = "gpu";
        }
      }
      const srv = sup === "ok" ? false : await qr3dServerAvailable("");
      if (!alive) return;
      setServer(srv);
      setSupport(sup);
    })();
    return () => {
      alive = false;
      abortRef.current?.abort();
      sessionRef.current?.stop();
      sessionRef.current = null;
    };
  }, []);

  useEffect(() => {
    const tick = () => setEta(sessionRef.current?.estimateSec({ format: s.format, quality: s.quality, loops: 1 }) ?? null);
    tick();
    const t = window.setInterval(tick, 2000);
    return () => window.clearInterval(t);
  }, [s.format, s.quality, motion.speed]);

  const resultUrl = result?.blob ? result.url : null;
  useEffect(() => () => { if (resultUrl) URL.revokeObjectURL(resultUrl); }, [resultUrl]);

  const run = useCallback(async (work: (signal: AbortSignal) => Promise<Blob | string>, via: "client" | "server") => {
    const ctl = new AbortController();
    abortRef.current = ctl;
    setMessage(null); setLimit(false); setResult(null);
    setProgress({ done: 0, text: "Начинаем…" });
    try {
      const out = await work(ctl.signal);
      setResult(typeof out === "string" ? { url: out, blob: null } : { url: URL.createObjectURL(out), blob: out });
      trackMetrikaGoal("qr3d_render", { via, place: "cabinet" });
    } catch (e) {
      if (ctl.signal.aborted) return;
      trackMetrikaGoal("qr3d_fail", { place: "cabinet" });
      if (e instanceof Qr3dRemoteError) {
        if (e.upgrade) setLimit(true); else setMessage(e.message);
      } else {
        setMessage("Видеокарта не справилась. Выберите 720p, закройте тяжёлые вкладки и попробуйте ещё раз.");
        setServer(await qr3dServerAvailable(""));
      }
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  }, []);

  const wait = useCallback((id: string, signal: AbortSignal) => waitQr3dJob("", id, (j) => setProgress({ done: j.progress, text: qr3dJobText(j) }), signal), []);

  useEffect(() => { if (!paid) trackEvent("dash.paywall_viewed", { feature: "qr3d" }); }, [paid]);

  // Ролик, который начали собирать на сервере до обновления страницы.
  useEffect(() => {
    const id = paid ? savedQr3dJob() : null;
    if (!id) return;
    const t = window.setTimeout(() => void run((signal) => wait(id, signal), "server"), 0);
    return () => window.clearTimeout(t);
  }, [paid, run, wait]);

  const start = (viaServer: boolean) => {
    if (!text) return setMessage("Вставьте ссылку: ролик соберётся с ней.");
    if (!design) return setMessage("Ссылка слишком длинная для ролика. Возьмите короткую или выберите свой QR-код.");
    if (!paid) return;
    const session = sessionRef.current;
    if (viaServer || !session) {
      void run(async (signal) => wait((await submitQr3dJob("", { text, ...s, loops: Number(s.loops), motion })).id, signal), "server");
      return;
    }
    void run(async (signal) => {
      const r = await session.export({ format: s.format, quality: s.quality, loops: Number(s.loops) }, (p) =>
        setProgress({ done: p.done, text: `${Math.round(p.done * 100)}%, осталось ${formatQr3dTime(p.leftSec)}. Не сворачивайте вкладку` }), signal);
      const { default: jsQR } = await import("jsqr");
      if (!qr3dReadable(r.frames, text, jsQR)) setMessage("Ролик готов, но автопроверка не прочитала код. Наведите телефон на экран перед публикацией.");
      return r.blob;
    }, "client");
  };

  const set = (k: keyof Settings) => (v: string) => { setS((p) => ({ ...p, [k]: v })); setResult(null); };
  const pickBadge = (id: string) => { if (id === "custom" && !logoSrc) fileRef.current?.click(); else set("badge")(id); };
  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError(null);
    try {
      const src = await readQr3dLogo(file);
      setLogoSrc(src); setLogoMode(defaultLogoMode(src)); set("badge")("custom");
    } catch (e) {
      setLogoError((e as Error).message);
    }
  };
  const unavailable = support !== null && !local && !server;

  return (
    <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-bold text-gray-900">3D QR для видео</h1>
      <p className="mt-1 max-w-2xl text-gray-600">
        Ролик MP4 со своим кодом для YouTube, VK, RUTUBE, Telegram и сторис. {paid ? "На вашем тарифе без ограничений." : "Настройте стиль и посмотрите превью, скачивание входит в PRO."}
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:gap-10">
        <div className="order-first min-w-0 lg:order-last">
          <div className="relative aspect-square overflow-hidden rounded-2xl bg-slate-950">
            <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full ${support && support !== "gpu" ? "" : "invisible"}`} aria-label="Превью 3D QR-кода" />
            {support === null && <Loader2 className="absolute inset-0 m-auto h-8 w-8 animate-spin text-white/70" />}
            {support === "gpu" && !result && (
              <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-300">
                {server ? "Живого превью в этом браузере нет, но ролик соберём на сервере." : "Этот браузер не умеет считать 3D. Откройте страницу в свежем Chrome, Edge или Safari на компьютере."}
              </p>
            )}
            {result && <video src={result.url} className="absolute inset-0 h-full w-full bg-slate-950 object-contain" controls autoPlay loop muted playsInline />}
          </div>

          <div className="mt-4 space-y-3">
            {busy ? (
              <div>
                <div className="h-2 overflow-hidden rounded-full bg-gray-200"><div className="h-full bg-indigo-600 transition-[width]" style={{ width: `${progress.done * 100}%` }} /></div>
                <div className="mt-2 flex items-center justify-between gap-3 text-sm text-gray-600">
                  <span aria-live="polite">{progress.text}</span>
                  <button type="button" onClick={() => abortRef.current?.abort()} className="min-h-10 px-2 font-semibold text-indigo-700">Отменить</button>
                </div>
              </div>
            ) : result ? (
              <>
                <button type="button" onClick={() => { trackMetrikaGoal("qr3d_download", { place: "cabinet" }); if (result.blob) downloadBlob(result.blob, `qr-3d-${s.style}.mp4`); else window.location.href = result.url; }}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-semibold text-white hover:bg-emerald-700">
                  <Download className="h-5 w-5" /> Скачать MP4
                </button>
                <button type="button" onClick={() => setResult(null)} className="min-h-11 w-full text-sm font-semibold text-gray-600">Вернуться к настройкам</button>
              </>
            ) : !paid ? null : (
              <>
                <button type="button" onClick={() => start(!local)} disabled={support === null || unavailable} className="h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">Создать ролик</button>
                {local && eta !== null && <p className="text-sm text-gray-500">Соберётся за {formatQr3dTime(eta)} на вашем устройстве.</p>}
                {!local && server && <p className="text-sm text-gray-500">Соберём на сервере в 720p, обычно за 5–15 минут. Страницу можно закрыть и вернуться позже в этом же браузере.</p>}
              </>
            )}
            {message && <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{message}</p>}
            {message && local && server && !busy && !result && (
              <button type="button" onClick={() => start(true)} className="min-h-11 w-full rounded-xl border border-gray-300 text-sm font-semibold text-gray-800">Собрать на сервере в 720p</button>
            )}
            {(!paid || limit) && (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4" data-upsell="qr3d">
                <p className="font-semibold text-indigo-950">Скачивайте 3D-ролики на PRO</p>
                <p className="mt-1 text-sm text-indigo-900">Роликов без ограничений: MP4 до 1080p, квадрат и вертикаль, зелёный фон для монтажа. {formatRub(PLAN_PRICING.PRO.yearlyRub)} в год.</p>
                <Link href="/dashboard/subscription" className="mt-3 inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white"><Sparkles className="h-4 w-4" /> Подключить PRO</Link>
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-6">
          <div>
            <label htmlFor="qr3d-code" className="mb-2 block text-sm font-semibold text-gray-900">Куда ведёт код</label>
            <select id="qr3d-code" value={code} disabled={busy} onChange={(e) => { setCode(e.target.value); setResult(null); }} className="h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-base">
              {codes.map((q) => <option key={q.id} value={q.code}>{q.label || q.code}</option>)}
              <option value={OWN_LINK}>Своя ссылка</option>
            </select>
            {code ? (
              <p className="mt-1.5 text-sm text-gray-500">Динамический код: адрес можно поменять и после публикации видео.</p>
            ) : (
              <>
                <input value={link} disabled={busy} onChange={(e) => { setLink(e.target.value); setResult(null); setMessage(null); }} inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={600} aria-label="Своя ссылка" placeholder="youtube.com/@kanal или t.me/kanal" className="mt-2 h-12 w-full rounded-xl border border-gray-300 px-4 text-base" />
                <p className={`mt-1.5 text-sm ${matrix ? "text-gray-500" : "text-amber-700"}`}>{matrix ? "Эту ссылку в готовом ролике поменять нельзя." : "Ссылка слишком длинная для ролика."}</p>
              </>
            )}
          </div>
          <Choice label="Стиль" value={s.style} options={QR3D_STYLES} onChange={set("style")} disabled={busy} />
          <div className="space-y-3">
            <Choice label="Значок в центре" value={s.badge} options={local ? [{ id: "custom", label: "Свой логотип" }, ...QR3D_BADGES] : QR3D_BADGES} onChange={pickBadge} disabled={busy} />
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" aria-label="Файл логотипа" onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ""; }} />
            {logoError && <p role="alert" className="text-sm text-amber-700">{logoError}</p>}
            {s.badge === "custom" && logoSrc && (
              <div className="space-y-3 rounded-xl bg-gray-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
                  <span className="min-w-0 truncate">{logoSrc.name}</span>
                  <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="min-h-10 font-semibold text-indigo-700">Заменить</button>
                </div>
                {logoSrc.transparent && (
                  <Choice label="Как показать" value={logoMode} options={[{ id: "shape", label: "Объёмная фигура" }, { id: "tile", label: "На плашке" }]} onChange={(v) => { setLogoMode(v as Qr3dLogoMode); setResult(null); }} disabled={busy} />
                )}
              </div>
            )}
          </div>
          <details className="rounded-2xl border border-gray-200 p-4" open>
            <summary className="cursor-pointer text-sm font-semibold text-gray-900">Движение</summary>
            <div className="mt-4 space-y-5">
              {QR3D_MOTION_FIELDS.map((f) => (
                <Choice key={f.key} label={f.label} value={motion[f.key]} options={f.options} onChange={(v) => { setMotion((m) => ({ ...m, [f.key]: v })); setResult(null); }} disabled={busy} />
              ))}
              {motion.camera === "spin" && <p className="text-sm text-gray-600">Во время оборота код не сканируется. Возьмите 2 или 4 цикла, чтобы зритель успел навести камеру.</p>}
            </div>
          </details>
          <Choice label="Формат" value={s.format} options={[...QR3D_FORMATS]} onChange={set("format")} disabled={busy} />
          <Choice label="Фон" value={s.background} options={[{ id: "studio", label: "Сцена" }, { id: "green", label: "Зелёный, для хромакея" }]} onChange={set("background")} disabled={busy} />
          {local && <Choice label="Качество" value={s.quality} options={[...QR3D_QUALITIES]} onChange={set("quality")} disabled={busy} />}
          <Choice label="Длина" value={s.loops} options={QR3D_LOOPS.map((l) => ({ id: String(l), label: l === 1 ? "1 цикл" : `${l} цикла` }))} onChange={set("loops")} disabled={busy} />
        </div>
      </div>
    </main>
  );
}
