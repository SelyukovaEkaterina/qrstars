import type { Metadata } from "next";
import { SITE_APP_MANIFEST_PATH, siteAppIconPath, siteAppShortName } from "@/lib/site-app";
import type { SiteAppProject } from "@/lib/site-app-server";

/** Ссылка на манифест и значок для iOS («На экран „Домой“» берёт apple-touch-icon, а не манифест). */
export function siteAppMetadata(app: SiteAppProject): Pick<Metadata, "manifest" | "appleWebApp" | "icons"> {
  return {
    manifest: SITE_APP_MANIFEST_PATH,
    appleWebApp: { capable: true, title: siteAppShortName(app.name), statusBarStyle: "default" },
    icons: { apple: [{ url: siteAppIconPath(180), sizes: "180x180" }] },
  };
}
