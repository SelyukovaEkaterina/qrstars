"use client";

import { useState } from "react";
import Link from "next/link";
import { Crown, ExternalLink, Loader2, Smartphone } from "lucide-react";
import Card from "@/components/ui/Card";
import { MICROSITE_HOST_SUFFIX } from "@/lib/microsite-host";
import { PLAN_PRICING } from "@/lib/plans";
import SiteAppGuide from "./SiteAppGuide";

interface SiteAppSettingsProps {
  projectId: string;
  hasPaidFeatures: boolean;
  /** `Establishment.siteAppEnabled`: по умолчанию выключено, владелец включает сам. */
  initialEnabled: boolean;
  /** Короткий адрес проекта: приложение ставится только с него. */
  shortSlug: string | null;
  /** «микросайт» или «визитка» — только для текстов. */
  kind?: "microsite" | "card";
  /** Короткий адрес задаётся в другом блоке (у микросайта — в свёрнутом «Оформлении»): кнопка его открывает. */
  onSetAddress?: () => void;
}

const DEMO_URL = `https://demo${MICROSITE_HOST_SUFFIX}`;

/**
 * «Приложение на телефоне» (PRO / «Сеть»): галочка `siteAppEnabled` (по умолчанию выключена) — на коротком адресе
 * появляются значок, офлайн-копия и предложение добавить на экран. На FREE — апселл.
 * Логика у гостя — `SiteAppInstall`, `src/lib/site-app.ts`.
 */
export default function SiteAppSettings({
  projectId,
  hasPaidFeatures,
  initialEnabled,
  shortSlug,
  kind = "microsite",
  onSetAddress,
}: SiteAppSettingsProps) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const what = kind === "card" ? "визитку" : "сайт";
  const content = kind === "card" ? "услуги, цены и контакты" : "меню, цены и контакты";

  if (!hasPaidFeatures) {
    const price = PLAN_PRICING.PRO.yearlyRub.toLocaleString("ru-RU");
    return (
      <Card className="border-indigo-200 bg-indigo-50/60 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-indigo-900">
              <Crown className="h-4 w-4 text-amber-500" />
              Приложение на телефоне
            </p>
            <p className="mt-1 text-sm text-gray-600">
              Клиенты добавляют ваш{kind === "card" ? "у" : ""} {what} на экран телефона значком с вашим логотипом: открывается в
              одно касание, {content} видны даже без интернета. PRO — {price} ₽ в год.{" "}
              <a href={DEMO_URL} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
                Демо с телефона
              </a>
            </p>
          </div>
          <Link
            href="/dashboard/subscription"
            data-upsell="site-app"
            className="inline-flex shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Подключить PRO
          </Link>
        </div>
        <SiteAppGuide kind={kind} />
      </Card>
    );
  }

  const toggle = async (next: boolean) => {
    setEnabled(next);
    setSaving(true);
    setError("");
    const res = await fetch(`/api/establishments/${projectId}/page`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteAppEnabled: next }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      setEnabled(!next);
      const json = await res?.json().catch(() => null);
      setError(json?.error || "Не удалось сохранить, попробуйте ещё раз");
    }
  };

  const address = shortSlug ? `${shortSlug}${MICROSITE_HOST_SUFFIX}` : null;
  return (
    <Card className="p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={enabled}
          disabled={saving}
          onChange={(e) => toggle(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
          data-testid="site-app-toggle"
        />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
            <Smartphone className="h-4 w-4 text-indigo-600" />
            Приложение на телефоне
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-400" />}
            {enabled && address && !saving && (
              <span className="ml-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">включено</span>
            )}
          </span>
          <span className="mt-1 block text-sm text-gray-600">
            Клиенты смогут добавить ваш{kind === "card" ? "у" : ""} {what} на экран телефона значком, а {content} будут
            открываться даже без интернета.
          </span>
        </span>
      </label>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {enabled && (address ? (
        <div className="mt-2 space-y-1.5 pl-8 text-sm text-gray-600">
          <p>
            Кто откроет{" "}
            <a href={`https://${address}`} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
              {address}
            </a>{" "}
            с телефона второй раз, увидит предложение добавить {what} на экран. Значок — ваш логотип
            {kind === "card" ? " или фото" : ""}, без интернета открывается последняя загруженная версия.
          </p>
          <p className="text-xs text-gray-500">
            Сколько человек установили и открыли со значка — в «Статистике». Снимете галочку — значок у клиентов
            останется, но будет открывать обычную страницу, без офлайн-копии.{" "}
            <a
              href={DEMO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline"
            >
              Как это выглядит
              <ExternalLink className="h-3 w-3" />
            </a>
          </p>
        </div>
      ) : (
        <p className="mt-2 pl-8 text-sm text-amber-700">
          Задайте короткий адрес {kind === "card" ? "визитки" : "страницы"}
          {onSetAddress ? " в «Оформлении»" : " выше"} — приложение ставится только с адреса вида имя{MICROSITE_HOST_SUFFIX}.
          {onSetAddress && (
            <>
              {" "}
              <button type="button" onClick={onSetAddress} className="font-medium text-indigo-600 hover:underline">
                Задать адрес
              </button>
            </>
          )}
        </p>
      ))}
      <SiteAppGuide kind={kind} />
    </Card>
  );
}
