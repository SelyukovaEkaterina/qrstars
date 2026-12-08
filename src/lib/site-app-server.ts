import { cache } from "react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import prisma from "@/lib/prisma";
import { resolveBrandSettings } from "@/lib/brand-theme";
import { demoReviewScan } from "@/lib/demo-qrcodes";
import { hasPaidFeatures } from "@/lib/plans";
import { SITE_APP_DEMO_SLUG } from "@/lib/site-app";

export interface SiteAppProject {
  name: string;
  description: string | null;
  brandColor: string;
  appearance: "light" | "dark";
  /** Картинка для значка: фото — на весь значок, логотип — в центре на фирменном цвете. */
  image: { url: string; fit: "photo" | "logo" } | null;
}

/**
 * Проект для приложения на коротком адресе или null, если приложения нет (адрес не найден, владелец не включил
 * галочку «Приложение на телефоне» или нет PRO / «Сети»).
 * `demo` — демо-микросайт кофейни (`demo.qrstars.ru`).
 */
export const loadSiteAppProject = cache(async (slug: string): Promise<SiteAppProject | null> => {
  if (slug === SITE_APP_DEMO_SLUG) {
    return {
      name: demoReviewScan.establishmentName,
      description: "Кофе на зерне собственной обжарки • Открыто до 22:00",
      brandColor: "#4f46e5",
      appearance: "light",
      image: { url: "/covers/coffee.jpg", fit: "photo" },
    };
  }

  const est = await prisma.establishment.findUnique({
    where: { shortSlug: slug },
    select: {
      name: true,
      landingSubtitle: true,
      logoUrl: true,
      coverUrl: true,
      brandColor: true,
      pageAppearance: true,
      landingTheme: true,
      siteAppEnabled: true,
      businessCard: { select: { fullName: true, title: true, avatarUrl: true } },
      user: { select: { subscriptions: { where: { status: "ACTIVE" }, select: { plan: true }, take: 1 } } },
      _count: { select: { qrcodes: { where: { isActive: true, mode: "LANDING" } } } },
    },
  });
  if (!est || !est.siteAppEnabled || !hasPaidFeatures(est.user.subscriptions[0]?.plan)) return null;

  const brand = resolveBrandSettings(est);
  // Как страница короткого адреса: визитка без микросайта открывается сама.
  const card = est._count.qrcodes === 0 ? est.businessCard : null;
  const image = card?.avatarUrl
    ? { url: card.avatarUrl, fit: "photo" as const }
    : est.logoUrl
      ? { url: est.logoUrl, fit: "logo" as const }
      : est.coverUrl
        ? { url: est.coverUrl, fit: "photo" as const }
        : null;

  return {
    name: card?.fullName?.trim() || est.name,
    description: card ? card.title : est.landingSubtitle,
    brandColor: brand.brandColor,
    appearance: brand.pageAppearance === "dark" ? "dark" : "light",
    image,
  };
});

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const PUBLIC_IMAGE_PREFIXES = ["/covers/", "/demo/", "/photo-presets/"];

function sniffImageType(buf: Buffer): "image/png" | "image/jpeg" | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  return null;
}

/**
 * Картинка проекта как data URL (PNG/JPEG) для отрисовки значка или null.
 * Только наши файлы: `/storage/…` из MinIO напрямую и картинки из `public/`. Чужие ссылки не скачиваем.
 */
export async function loadSiteAppImageDataUrl(url: string): Promise<string | null> {
  let buf: Buffer | null = null;
  try {
    if (url.startsWith("/storage/") && !url.includes("..")) {
      const endpoint = (process.env.S3_ENDPOINT || "http://localhost:9000").replace(/\/+$/, "");
      const bucket = process.env.S3_BUCKET || "qrwin-logos";
      const res = await fetch(`${endpoint}/${bucket}/${url.slice("/storage/".length)}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return null;
      const len = Number(res.headers.get("content-length") || 0);
      if (len > MAX_IMAGE_BYTES) return null;
      buf = Buffer.from(await res.arrayBuffer());
    } else if (PUBLIC_IMAGE_PREFIXES.some((p) => url.startsWith(p)) && !url.includes("..")) {
      buf = await readFile(path.join(process.cwd(), "public", url.split("?")[0]));
    }
  } catch {
    return null;
  }
  if (!buf || buf.length > MAX_IMAGE_BYTES) return null;
  const type = sniffImageType(buf);
  return type ? `data:${type};base64,${buf.toString("base64")}` : null;
}
