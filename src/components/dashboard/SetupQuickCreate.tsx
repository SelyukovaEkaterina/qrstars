"use client";

import { useRef, useState } from "react";
import { ArrowRight, FileUp, Link2, QrCode, Wifi } from "lucide-react";
import Button from "@/components/ui/Button";
import MapReviewHint from "@/components/dashboard/MapReviewHint";
import { detectMapReviewLink, type MapReviewPlatform } from "@/lib/map-review-link";
import { classifyQuickInput } from "@/lib/quick-input";
import { REDIRECT_INTERSTITIAL_SECONDS } from "@/lib/redirect-interstitial";

/** Синхронно с FILE_MAX_SIZE в `src/lib/file-assets.ts` (тот модуль серверный). */
const FILE_MAX_MB = 25;

export type QuickMode = "link" | "file" | "wifi";

/**
 * Верх экрана выбора мастера: «просто QR» на ссылку, файл или Wi‑Fi без выбора сценария.
 * В поле ссылки вставляли путь к файлу на компьютере и пароль Wi‑Fi (2026-11-25) —
 * такой ввод сам переключает вкладку.
 */
export default function SetupQuickCreate({
  loading,
  paidFeatures,
  initialUrl = "",
  suggestReviews = true,
  onLink,
  onReviews,
  onCreate,
  onInvalid,
}: {
  loading: boolean;
  paidFeatures: boolean;
  /** Ссылка распознана — дальше как раньше: форма редиректа и создание QR. */
  onLink: (url: string) => void;
  /** Ссылка, вставленная ещё до входа, — подставляем в поле. */
  initialUrl?: string;
  /** Предлагать «QR для отзывов» для карточек 2GIS / Яндекс Карт (не нужно, если площадка уже есть). */
  suggestReviews?: boolean;
  onReviews: (url: string, platform: MapReviewPlatform) => void;
  /** Создать QR на файл / Wi‑Fi. Возвращает текст ошибки или null при успехе. */
  onCreate: (
    intent: "file" | "wifi",
    extra: { fileAssetId?: string; wifiSsid?: string; wifiPassword?: string },
  ) => Promise<string | null>;
  /** Для аналитики: что ввели и почему не прошло. */
  onInvalid: (reason: string, input: string, mode: QuickMode) => void;
}) {
  const [mode, setMode] = useState<QuickMode>("link");
  const [url, setUrl] = useState(initialUrl);
  /** Вставили карточку с карт: спрашиваем, нужны отзывы или просто ссылка. */
  const [mapLink, setMapLink] = useState<{ url: string; platform: MapReviewPlatform } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ssid, setSsid] = useState("");
  const [password, setPassword] = useState("");
  const [uploading, setUploading] = useState(false);
  /** Файл больше лимита — предлагаем Яндекс Диск (2026-11-28: так уходили видео с телефона). */
  const [tooBig, setTooBig] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = loading || uploading;

  const switchMode = (next: QuickMode, message = "") => {
    setMode(next);
    setError("");
    setNotice(message);
    setTooBig(false);
  };

  const submitLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = url.trim();
    if (!raw) {
      setError("Вставьте ссылку, например example.com или t.me/ваш_канал");
      return;
    }
    const input = classifyQuickInput(raw);
    if (input.kind === "link") {
      setError("");
      const platform = suggestReviews ? detectMapReviewLink(input.url) : null;
      if (platform && mapLink?.url !== input.url) {
        setMapLink({ url: input.url, platform });
        return;
      }
      onLink(input.url);
      return;
    }
    onInvalid(`quick_link_${input.kind}`, raw, "link");
    if (input.kind === "file") {
      switchMode(
        "file",
        `«${input.fileName}» лежит на вашем компьютере — с телефона по такому адресу его не открыть. Загрузите файл сюда, и QR будет вести на него.`,
      );
      return;
    }
    if (input.kind === "wifi") {
      setSsid(input.ssid);
      setPassword(input.password);
      switchMode("wifi", "Для Wi‑Fi есть отдельный QR: гость наведёт камеру и подключится без ввода пароля.");
      return;
    }
    setError(
      input.kind === "app"
        ? "Это ссылка приложения — у гостя она может не открыться. Вставьте обычную ссылку https://…"
        : input.kind === "phone"
          ? "Похоже на номер телефона — для него подойдёт «QR-визитка» ниже: звонок и мессенджеры в одно нажатие."
          : "Это не похоже на ссылку. Нужен адрес вида example.com. Для документа или фото — вкладка «Файл», для пароля сети — «Wi‑Fi».",
    );
  };

  const uploadFile = async (file: File) => {
    setError("");
    setTooBig(false);
    if (file.size > FILE_MAX_MB * 1024 * 1024) {
      setTooBig(true);
      setError(
        `Файл больше ${FILE_MAX_MB} МБ. Загрузите его на Яндекс Диск, нажмите «Поделиться» → «Скопировать ссылку» и сделайте QR на эту ссылку. Видео Диск откроет прямо в браузере.`,
      );
      onInvalid("quick_file_too_big", file.name, "file");
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/file-assets/upload", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { fileAsset?: { id: string }; error?: string };
      if (!res.ok || !data.fileAsset) {
        const msg = data.error || "Не удалось загрузить файл. Попробуйте ещё раз.";
        setError(msg);
        onInvalid("quick_file_upload_failed", msg, "file");
        return;
      }
      const createError = await onCreate("file", { fileAssetId: data.fileAsset.id });
      if (createError) setError(createError);
    } catch {
      setError("Ошибка соединения. Попробуйте ещё раз.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const submitWifi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ssid.trim()) {
      setError("Укажите название сети — как она называется в списке Wi‑Fi на телефоне");
      onInvalid("quick_wifi_no_ssid", "", "wifi");
      return;
    }
    if (password.trim() && password.trim().length < 8) {
      setError("Пароль Wi‑Fi — не короче 8 символов. Если пароля нет, оставьте поле пустым.");
      onInvalid("quick_wifi_short_password", "", "wifi");
      return;
    }
    setError("");
    const createError = await onCreate("wifi", { wifiSsid: ssid.trim(), wifiPassword: password.trim() });
    if (createError) setError(createError);
  };

  const tabs: { id: QuickMode; label: string; icon: typeof Link2 }[] = [
    { id: "link", label: "Ссылка", icon: Link2 },
    { id: "file", label: "Файл", icon: FileUp },
    { id: "wifi", label: "Wi‑Fi", icon: Wifi },
  ];

  const inputClass = (invalid: boolean) =>
    `h-12 w-full min-w-0 rounded-xl border bg-white px-4 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 ${
      invalid ? "border-red-400" : "border-slate-300"
    }`;

  return (
    <section
      className="mx-auto w-full max-w-2xl rounded-2xl border-2 border-emerald-300 bg-white p-5 shadow-lg shadow-emerald-100/70 sm:p-6"
      aria-labelledby="quick-link-title"
    >
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-100 to-teal-50 text-emerald-700 ring-1 ring-emerald-200/60">
          <QrCode className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <h2 id="quick-link-title" className="text-lg font-bold leading-snug text-slate-900">
            Просто QR-код
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            На сайт, соцсеть, документ или Wi‑Fi — содержимое можно поменять после печати
          </p>
        </div>
      </div>

      <div role="tablist" aria-label="Что откроет QR-код" className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => switchMode(id)}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition ${
              mode === id ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm leading-relaxed text-emerald-900">{notice}</p>
      )}

      {mode === "link" && (
        <form onSubmit={submitLink} noValidate className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="quick-link-url" className="sr-only">
            Ссылка
          </label>
          <input
            id="quick-link-url"
            type="text"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setMapLink(null);
              if (error) setError("");
            }}
            placeholder="https://example.com"
            aria-invalid={error ? true : undefined}
            aria-describedby="quick-link-status"
            className={`${inputClass(!!error)} sm:flex-1`}
          />
          <Button type="submit" className="h-12 whitespace-nowrap px-6 text-base" disabled={busy}>
            {busy ? "Создаём…" : "Создать QR"}
            {!busy && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </form>
      )}

      {mode === "link" && mapLink && (
        <MapReviewHint
          platform={mapLink.platform}
          disabled={busy}
          onReviews={() => onReviews(mapLink.url, mapLink.platform)}
          onLink={() => onLink(mapLink.url)}
        />
      )}

      {mode === "file" && (
        <div>
          <input
            ref={fileRef}
            id="quick-file"
            type="file"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadFile(file);
            }}
          />
          <label
            htmlFor="quick-file"
            className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-4 text-center transition ${
              busy ? "pointer-events-none opacity-60" : "hover:border-emerald-400 hover:bg-emerald-50/50"
            } ${error ? "border-red-300" : "border-slate-300"}`}
          >
            <FileUp className="h-6 w-6 text-emerald-600" />
            <span className="text-base font-semibold text-slate-900">
              {busy ? "Загружаем и создаём QR…" : "Выбрать файл"}
            </span>
            <span className="text-xs text-slate-500">PDF, Word, Excel, фото, видео — до {FILE_MAX_MB} МБ</span>
          </label>
        </div>
      )}

      {mode === "wifi" && (
        <form onSubmit={submitWifi} noValidate className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor="quick-wifi-ssid" className="mb-1 block text-sm font-medium text-slate-700">
                Название сети
              </label>
              <input
                id="quick-wifi-ssid"
                type="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={ssid}
                onChange={(e) => {
                  setSsid(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Romashka_Guest"
                className={`${inputClass(!!error && !ssid.trim())} ym-hide-content`}
              />
            </div>
            <div>
              <label htmlFor="quick-wifi-password" className="mb-1 block text-sm font-medium text-slate-700">
                Пароль
              </label>
              <input
                id="quick-wifi-password"
                type="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Пусто — сеть без пароля"
                className={`${inputClass(false)} ym-disable-keys ym-hide-content`}
              />
            </div>
          </div>
          <Button type="submit" className="h-12 w-full text-base" disabled={busy}>
            {busy ? "Создаём…" : "Создать QR для Wi‑Fi"}
            {!busy && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </form>
      )}

      <div id="quick-link-status" className="mt-2" aria-live="polite">
        {error ? (
          <>
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
            {tooBig && mode === "file" && (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <a
                  href="https://disk.yandex.ru/client/disk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-emerald-400 hover:text-emerald-800"
                >
                  Открыть Яндекс Диск
                </a>
                <button
                  type="button"
                  onClick={() =>
                    switchMode("link", "Вставьте ссылку из Яндекс Диска — QR будет вести на файл.")
                  }
                  className="inline-flex h-11 items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
                >
                  Вставить ссылку
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="text-xs leading-relaxed text-slate-500">
            {mode === "link"
              ? paidFeatures
                ? "Бесплатно. Цвета, логотип и форму кода настроите на следующем шаге."
                : `Бесплатно. Цвета, логотип и форму настроите дальше. На FREE гость ${REDIRECT_INTERSTITIAL_SECONDS} сек. видит экран QrStars перед переходом, в PRO — сразу.`
              : mode === "file"
                ? "Бесплатно. Гость откроет или скачает файл. Файл можно заменить, QR останется тем же."
                : "Бесплатно. Гость наведёт камеру и подключится к сети. Пароль можно поменять в кабинете."}
          </p>
        )}
      </div>
    </section>
  );
}
