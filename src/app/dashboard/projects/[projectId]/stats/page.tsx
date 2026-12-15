import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { sessionUserId } from "@/lib/session-user";
import { canAccessAnalytics, requireEstablishmentAccess } from "@/lib/establishment-access";
import { isUnassignedProjectId, projectCardPath, projectPagePath, projectQrcodesPath } from "@/lib/project-routes";
import { METRIKA_SETTINGS_ANCHOR } from "@/lib/owner-metrika";
import EnhancedAnalytics from "@/components/dashboard/EnhancedAnalytics";
import BasicAnalytics from "@/components/dashboard/BasicAnalytics";
import Link from "next/link";
import { BarChart3, ChevronRight, Crown, ExternalLink } from "lucide-react";

export default async function ProjectStatsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  const userId = sessionUserId(session);
  if (!userId) redirect("/login?session=expired");

  const { projectId } = await params;
  if (isUnassignedProjectId(projectId)) {
    redirect(projectQrcodesPath(projectId));
  }

  const access = await requireEstablishmentAccess(userId, projectId);
  if (!access.ok) notFound();

  const [establishment, isPro] = await Promise.all([
    prisma.establishment.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        metrikaCounterId: true,
        businessCard: { select: { id: true } },
        // BasicAnalytics считает распределение и динамику на клиенте —
        // берём только нужные поля, без текстов отзывов.
        reviews: {
          select: {
            id: true,
            rating: true,
            isNegative: true,
            qrCodeId: true,
            createdAt: true,
          },
        },
        qrcodes: {
          select: { id: true, code: true, label: true, mode: true, scansCount: true },
        },
      },
    }),
    // Тариф проверяем по владельцу проекта: участник видит PRO-аналитику PRO-проекта.
    canAccessAnalytics(userId, projectId),
  ]);
  if (!establishment) notFound();

  // Блок «Своя Яндекс Метрика» живёт в редакторе микросайта, а у визитки без микросайта —
  // в редакторе визитки (там же условие показа: визитка и её QR, нет LANDING).
  const hasLanding = establishment.qrcodes.some((q) => q.mode === "LANDING");
  const metrikaInCard =
    !hasLanding && !!establishment.businessCard && establishment.qrcodes.some((q) => q.mode === "BUSINESS_CARD");
  const metrikaSettingsHref = `${metrikaInCard ? projectCardPath(projectId) : projectPagePath(projectId)}#${METRIKA_SETTINGS_ANCHOR}`;
  const counterId = establishment.metrikaCounterId;

  return (
    <div className="flex bg-gray-50">
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="max-w-6xl mx-auto space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Статистика</h1>
            <p className="text-gray-500 mt-1">Сканирования, переходы и оценки проекта</p>
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="flex min-w-0 items-start gap-2 text-gray-700">
              <BarChart3 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <span>
                {counterId && isPro ? (
                  <>
                    Своя Яндекс Метрика подключена: счётчик <span className="font-mono">{counterId}</span>
                  </>
                ) : counterId ? (
                  <>Своя Яндекс Метрика: счётчик {counterId} не работает, пока не продлён PRO</>
                ) : (
                  <>
                    Нужны подробные отчёты? Подключите свою Яндекс Метрику к страницам проекта
                    {isPro ? "" : " (PRO)"}
                  </>
                )}
              </span>
            </p>
            <div className="flex shrink-0 items-center gap-4 pl-6 sm:pl-0">
              {counterId && isPro && (
                <a
                  href={`https://metrika.yandex.ru/dashboard?id=${counterId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700"
                >
                  Отчёты <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <Link
                href={metrikaSettingsHref}
                className="inline-flex items-center gap-0.5 font-medium text-indigo-600 hover:text-indigo-700"
              >
                {counterId ? "Настроить" : "Подключить"} <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {isPro ? (
            <EnhancedAnalytics lockedEstablishmentId={projectId} title={null} />
          ) : (
            <>
              <div className="bg-gradient-to-r from-indigo-500 to-purple-600 rounded-xl p-6 text-white">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold flex items-center gap-2">
                      <Crown className="w-5 h-5" />
                      Расширенная статистика — на PRO
                    </h2>
                    <p className="text-indigo-100 mt-1 text-sm">
                      Детализация по устройствам, регионам и выгрузка CSV
                    </p>
                  </div>
                  <Link
                    href="/dashboard/subscription"
                    className="inline-flex items-center justify-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    Подключить PRO
                  </Link>
                </div>
              </div>
              <BasicAnalytics
                lockedEstablishmentId={projectId}
                establishments={[
                  {
                    id: establishment.id,
                    name: establishment.name,
                    reviews: establishment.reviews.map((r) => ({
                      id: r.id,
                      rating: r.rating,
                      isNegative: r.isNegative,
                      qrCodeId: r.qrCodeId,
                      createdAt: r.createdAt.toISOString(),
                    })),
                    qrcodes: establishment.qrcodes,
                  },
                ]}
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
