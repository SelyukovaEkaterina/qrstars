import Link from "next/link";
import { getStickerFakeDoorReport, parseReportDays, type StickerReportRow } from "@/lib/sticker-fakedoor-report";
import {
  STICKER_DELIVERY,
  STICKER_DESIGNS,
  STICKER_ITEMS,
  STICKER_REASONS,
  labelOf,
} from "@/lib/sticker-fakedoor";

export const dynamic = "force-dynamic";

const PERIODS = [7, 30, 90, 180];

function rub(n: number | null): string {
  return n === null ? "—" : `${n.toLocaleString("ru-RU")} ₽`;
}

function List({ title, rows }: { title: string; rows: StickerReportRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.users));
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 p-5">
      <h3 className="mb-3 text-sm font-semibold text-white">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">Пока пусто</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center gap-3 text-sm">
              <span className="w-48 shrink-0 truncate text-gray-300">{r.label}</span>
              <div className="h-4 min-w-0 flex-1 overflow-hidden rounded bg-gray-800">
                <div className="h-full rounded bg-indigo-500" style={{ width: `${(r.users / max) * 100}%` }} />
              </div>
              <span className="w-10 shrink-0 text-right font-medium text-white">{r.users}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default async function AdminStickersPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const { days: daysParam } = await searchParams;
  const days = parseReportDays(daysParam);
  const report = await getStickerFakeDoorReport(days);
  const top = Math.max(1, report.funnel[0]?.users ?? 0, ...report.funnel.map((s) => s.users));

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Наклейки: fake door</h1>
          <p className="mt-1 text-sm text-gray-500">
            Кнопка «Заказать готовые наклейки» в карточке QR и конструкторе таблички (гипотеза H-016). Уникальные
            пользователи, без ADMIN и тестовых.
          </p>
        </div>
        <div className="flex gap-1 rounded-lg bg-gray-900 p-1">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={`/admin/stickers?days=${p}`}
              className={`rounded-md px-3 py-1.5 text-sm ${p === days ? "bg-indigo-600 text-white" : "text-gray-400 hover:text-white"}`}
            >
              {p} дн.
            </Link>
          ))}
        </div>
      </div>

      <div className="mb-6 rounded-xl border border-gray-800 bg-gray-900 p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Воронка</h2>
        <div className="space-y-2">
          {report.funnel.map((step, i) => {
            const prev = i > 0 ? report.funnel[i - 1].users : null;
            return (
              <div key={step.key} className="flex items-center gap-3 text-sm">
                <span className="w-64 shrink-0 text-gray-300">{step.label}</span>
                <div className="h-6 min-w-0 flex-1 overflow-hidden rounded bg-gray-800">
                  <div className="h-full rounded bg-amber-500" style={{ width: `${(step.users / top) * 100}%` }} />
                </div>
                <span className="w-28 shrink-0 text-right font-medium text-white">
                  {step.users}
                  {prev ? (
                    <span className="ml-1 font-normal text-gray-500">{Math.round((step.users / prev) * 100)}%</span>
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-sm text-gray-400">Просят сообщить о запуске: {report.notifyCount}</p>
      </div>

      <div className="mb-6 rounded-xl border border-gray-800 bg-gray-900 p-6">
        <h2 className="mb-1 text-lg font-semibold text-white">Какая цена кажется нормальной</h2>
        <p className="mb-4 text-sm text-gray-500">Медианы по последнему ответу каждого человека, с доставкой.</p>
        {report.prices.length === 0 ? (
          <p className="text-sm text-gray-500">Ответов пока нет</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-gray-500">
              <tr>
                <th className="pb-2 font-medium">Набор</th>
                <th className="pb-2 text-right font-medium">Ответов</th>
                <th className="pb-2 text-right font-medium">Нормально</th>
                <th className="pb-2 text-right font-medium">За штуку</th>
                <th className="pb-2 text-right font-medium">Уже дорого</th>
              </tr>
            </thead>
            <tbody className="text-gray-200">
              {report.prices.map((p) => (
                <tr key={p.label} className="border-t border-gray-800">
                  <td className="py-2">{p.label}</td>
                  <td className="py-2 text-right">{p.answers}</td>
                  <td className="py-2 text-right font-semibold text-white">{rub(p.medianPrice)}</td>
                  <td className="py-2 text-right">{rub(p.medianPerUnit)}</td>
                  <td className="py-2 text-right">{rub(p.medianTooExpensive)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <List title="Откуда открывают" rows={report.places} />
        <List title="Что выбирают («Оформить»)" rows={report.items} />
        <List title="Оформление" rows={report.designs} />
        <List title="Количество" rows={report.quantities} />
        <List title="Где забрать" rows={report.delivery} />
        <List title="Почему не печатают сами" rows={report.reasons} />
      </div>

      <div className="rounded-xl border border-gray-800 bg-gray-900 p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Ответы ({report.responses.length})</h2>
        {report.responses.length === 0 ? (
          <p className="text-sm text-gray-500">Пока никто не ответил</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-left text-gray-500">
                <tr>
                  <th className="pb-2 font-medium">Когда</th>
                  <th className="pb-2 font-medium">Пользователь</th>
                  <th className="pb-2 font-medium">Набор</th>
                  <th className="pb-2 text-right font-medium">Цена</th>
                  <th className="pb-2 text-right font-medium">Дорого</th>
                  <th className="pb-2 font-medium">Доставка</th>
                  <th className="pb-2 font-medium">Почему не сам</th>
                  <th className="pb-2 font-medium">Город, комментарий</th>
                </tr>
              </thead>
              <tbody className="align-top text-gray-200">
                {report.responses.map((r) => (
                  <tr key={`${r.email}-${r.at}`} className="border-t border-gray-800">
                    <td className="py-2 pr-3 whitespace-nowrap text-gray-400">
                      {new Date(r.at).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", dateStyle: "short", timeStyle: "short" })}
                    </td>
                    <td className="py-2 pr-3">
                      {r.email}
                      {r.notify && <span className="ml-1 rounded bg-emerald-900 px-1.5 text-xs text-emerald-300">ждёт</span>}
                    </td>
                    <td className="py-2 pr-3">
                      {labelOf(STICKER_ITEMS, r.item)} × {r.qty}
                      <span className="block text-xs text-gray-500">{labelOf(STICKER_DESIGNS, r.design)}</span>
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold whitespace-nowrap">{rub(r.price)}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">{rub(r.tooExpensive)}</td>
                    <td className="py-2 pr-3">{r.delivery ? labelOf(STICKER_DELIVERY, r.delivery) : "—"}</td>
                    <td className="py-2 pr-3 text-xs">
                      {r.reasons
                        .split(",")
                        .filter(Boolean)
                        .map((id) => labelOf(STICKER_REASONS, id))
                        .join(", ") || "—"}
                    </td>
                    <td className="py-2 text-xs">
                      {r.city && <span className="block">{r.city}</span>}
                      {r.comment && <span className="block text-gray-400">{r.comment}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
