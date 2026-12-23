import { getServerSession } from "next-auth";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Qr3dStudio from "@/components/dashboard/Qr3dStudio";
import { authOptions } from "@/lib/auth";
import { hasPaidFeatures } from "@/lib/plans";
import { sessionUserId } from "@/lib/session-user";
import { effectivePlan, findActiveSubscription } from "@/lib/subscription-utils";

export const metadata: Metadata = { title: "3D QR для видео — QrStars" };

export default async function Qr3dPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const session = await getServerSession(authOptions);
  const userId = session ? sessionUserId(session) : null;
  if (!userId) redirect("/login");
  const [{ code }, sub] = await Promise.all([searchParams, findActiveSubscription(userId)]);
  return <Qr3dStudio paid={hasPaidFeatures(effectivePlan(sub))} initialCode={typeof code === "string" ? code : null} />;
}
