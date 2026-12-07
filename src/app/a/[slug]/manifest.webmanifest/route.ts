import { loadSiteAppProject } from "@/lib/site-app-server";
import { buildSiteAppManifest } from "@/lib/site-app";

/**
 * Манифест приложения короткого адреса: `{slug}.qrstars.ru/manifest.webmanifest` (перезапись в middleware).
 * Только PRO / «Сеть» и демо; иначе 404 — браузер не предложит установку.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await loadSiteAppProject(slug);
  if (!project) return new Response("Not found", { status: 404 });
  const manifest = buildSiteAppManifest(project);
  return new Response(JSON.stringify(manifest), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
