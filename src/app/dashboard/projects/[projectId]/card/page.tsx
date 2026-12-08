import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { resolveBrandSettings } from "@/lib/brand-theme";
import { isUnassignedProjectId, projectQrcodesPath } from "@/lib/project-routes";
import { normalizeCardGallery, normalizeCardServices, parseCardSocialLinks } from "@/lib/business-card";
import ProjectCardEditor from "@/components/dashboard/project/ProjectCardEditor";
import { establishmentHasPaidFeatures, establishmentMicrositeAccess } from "@/lib/establishment-access";
import { isMicrositeFrozen } from "@/lib/qr-mode-access";
import { resolveSiteTemplate } from "@/lib/site-templates";
import { suggestMicrositeSlug } from "@/lib/microsite-host";

/** Доступ к проекту проверяет layout `projects/[projectId]`. */
export default async function ProjectCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ welcome?: string }>;
}) {
  const { projectId } = await params;
  if (isUnassignedProjectId(projectId)) {
    redirect(projectQrcodesPath(projectId));
  }
  const { welcome } = await searchParams;

  const est = await prisma.establishment.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      brandColor: true,
      pageAppearance: true,
      landingTheme: true,
      shortSlug: true,
      siteTemplate: true,
      metrikaCounterId: true,
      siteAppEnabled: true,
      industry: true,
      _count: { select: { qrcodes: { where: { mode: "LANDING" } } } },
      businessCard: { include: { contactMessenger: true } },
      qrcodes: {
        where: { mode: "BUSINESS_CARD" },
        select: { id: true, code: true, label: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!est) redirect("/dashboard");

  const brand = resolveBrandSettings(est);
  const hasPaidFeatures = await establishmentHasPaidFeatures(est.id);
  const card = est.businessCard
    ? JSON.parse(
        JSON.stringify({
          ...est.businessCard,
          socialLinks: parseCardSocialLinks(est.businessCard.socialLinks),
          services: normalizeCardServices(est.businessCard.services),
          gallery: normalizeCardGallery(est.businessCard.gallery),
        }),
      )
    : null;

  return (
    <div className="flex bg-gray-50">
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <ProjectCardEditor
          projectId={est.id}
          initialCard={card}
          brandColor={brand.brandColor}
          pageAppearance={brand.pageAppearance}
          cardQrcodes={est.qrcodes}
          welcome={welcome === "1"}
          hasPaidFeatures={hasPaidFeatures}
          cardSite={
            est._count.qrcodes === 0
              ? {
                  template: resolveSiteTemplate(est.siteTemplate, est.industry ?? "SERVICES"),
                  hasPaidFeatures,
                  frozen: isMicrositeFrozen(await establishmentMicrositeAccess(est.id)),
                }
              : null
          }
          shortAddress={
            // С микросайтом короткий адрес открывает его, а не визитку — тогда блок не показываем.
            est._count.qrcodes === 0
              ? {
                  hasPaidFeatures,
                  slug: est.shortSlug,
                  suggestion: suggestMicrositeSlug(est.businessCard?.fullName),
                }
              : null
          }
          metrika={
            est._count.qrcodes === 0
              ? {
                  hasPaidFeatures,
                  counterId: est.metrikaCounterId,
                  slug: est.shortSlug,
                  siteAppEnabled: est.siteAppEnabled,
                }
              : null
          }
        />
      </main>
    </div>
  );
}
