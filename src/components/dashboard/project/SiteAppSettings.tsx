"use client";

import Link from "next/link";
import { Crown, ExternalLink, Smartphone } from "lucide-react";
import Card from "@/components/ui/Card";
import { MICROSITE_HOST_SUFFIX } from "@/lib/microsite-host";
import { PLAN_PRICING } from "@/lib/plans";

interface SiteAppSettingsProps {
  hasPaidFeatures: boolean;
  /** Короткий адрес проекта: приложение ставится только с него. */
  shortSlug: string | null;
  /** «микросайт» или «визитка» — только для текстов. */
  kind?: "microsite" | "card";
}

const DEMO_URL = `https://demo${MICROSITE_HOST_SUFFIX}`;

/**
 * «Приложение на телефоне» (PRO / «Сеть»): настроек нет — работает само на коротком адресе.
 * Блок объясняет, что видит гость, и продаёт PRO на FREE. Логика — `SiteAppInstall`, `src/lib/site-app.ts`.
 */
export default function SiteAppSettings({ hasPaidFeatures, shortSlug, kind = "microsite" }: SiteAppSettingsProps) {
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
      </Card>
    );
  }

  const address = shortSlug ? `${shortSlug}${MICROSITE_HOST_SUFFIX}` : null;
  return (
    <Card className="p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
        <Smartphone className="h-4 w-4 text-indigo-600" />
        Приложение на телефоне
        {address && (
          <span className="ml-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">включено</span>
        )}
      </p>
      {address ? (
        <div className="mt-1 space-y-1.5 text-sm text-gray-600">
          <p>
            Кто откроет{" "}
            <a href={`https://${address}`} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
              {address}
            </a>{" "}
            с телефона второй раз, увидит предложение добавить {what} на экран. Значок — ваш логотип
            {kind === "card" ? " или фото" : ""}, без интернета открывается последняя загруженная версия: {content}.
          </p>
          <p className="text-xs text-gray-500">
            Сколько человек установили и открыли со значка — в «Статистике». Подскажите клиентам на табличке или в
            сторис: «Добавьте нас на экран телефона».{" "}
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
        <p className="mt-1 text-sm text-gray-600">
          Задайте короткий адрес {kind === "card" ? "визитки" : "страницы"} выше — приложение ставится с адреса вида
          имя{MICROSITE_HOST_SUFFIX}: значок с вашим логотипом на экране телефона, {content} без интернета.
        </p>
      )}
    </Card>
  );
}
