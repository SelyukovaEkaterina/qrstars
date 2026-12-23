import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import SetupStartWizard from "@/components/dashboard/SetupStartWizard";
import prisma from "@/lib/prisma";
import { establishmentAccessWhere } from "@/lib/establishment-access";
import type { RegistrationUtm } from "@/lib/registration-utm";
import { parseRegistrationUtm } from "@/lib/registration-utm";
import {
  canAddEstablishment,
  countUserEstablishments,
  effectivePlan,
  findActiveSubscription,
  hasPaidFeatures,
} from "@/lib/subscription-utils";

export default async function SetupStartPage({
  searchParams,
}: {
  searchParams: Promise<{ rerun?: string; project?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");

  const { rerun, project } = await searchParams;
  const isRerun = rerun === "1" || rerun === "true";
  const userId = (session.user as Record<string, unknown>).id as string;

  const [establishmentRows, ownedCount, subscription, userRow] = await Promise.all([
    prisma.establishment.findMany({
      where: establishmentAccessWhere(userId),
      select: {
        id: true,
        name: true,
        industry: true,
        yandexMapsUrl: true,
        twoGisUrl: true,
        phone: true,
        legalName: true,
        inn: true,
        businessCardId: true,
        userId: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    countUserEstablishments(userId),
    findActiveSubscription(userId),
    prisma.user.findUnique({
      where: { id: userId },
      select: { registrationUtm: true, name: true, phone: true },
    }),
  ]);

  const establishments = establishmentRows.map(({ userId: ownerId, ...rest }) => ({
    ...rest,
    isOwn: ownerId === userId,
  }));
  const plan = effectivePlan(subscription);
  const canAddNewEstablishment = canAddEstablishment(plan, ownedCount);
  const paid = hasPaidFeatures(plan);
  // «Новый QR» из проекта: сразу этот проект (только свой или с доступом).
  const initialProjectId =
    !isRerun && project && establishments.some((e) => e.id === project) ? project : null;
  const initialRegistrationUtm = parseRegistrationUtm(userRow?.registrationUtm) as RegistrationUtm | null;

  return (
    <SetupStartWizard
      rerun={isRerun}
      existingEstablishments={establishments}
      initialProjectId={initialProjectId}
      canAddNewEstablishment={canAddNewEstablishment}
      hasPaidFeatures={paid}
      initialRegistrationUtm={initialRegistrationUtm}
      ownerName={userRow?.name ?? ""}
      ownerPhone={userRow?.phone ?? ""}
    />
  );
}
