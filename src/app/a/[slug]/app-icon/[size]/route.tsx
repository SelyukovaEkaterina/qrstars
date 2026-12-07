import { ImageResponse } from "next/og";
import { loadSiteAppImageDataUrl, loadSiteAppProject } from "@/lib/site-app-server";
import { isSiteAppIconSize } from "@/lib/site-app";

/**
 * Значок приложения короткого адреса (`/app-icon-{180|192|512}.png` на поддомене).
 * Фото (визитка, обложка) — на весь значок; логотип — по центру на белой плашке поверх фирменного цвета;
 * без картинки — нейтральная витрина. Текста нет: в генераторе картинок нет шрифта с кириллицей.
 * Всё важное — в центральных 60%, поэтому значок годится и как maskable.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; size: string }> }) {
  const { slug, size: rawSize } = await params;
  const size = Number(rawSize);
  if (!isSiteAppIconSize(size)) return new Response("Not found", { status: 404 });
  const project = await loadSiteAppProject(slug);
  if (!project) return new Response("Not found", { status: 404 });

  const dataUrl = project.image ? await loadSiteAppImageDataUrl(project.image.url) : null;
  const fit = dataUrl ? project.image!.fit : null;
  const plate = Math.round(size * 0.6);
  const glyph = Math.round(size * 0.46);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: project.brandColor,
        }}
      >
        {fit === "photo" && (
           
          <img src={dataUrl!} width={size} height={size} style={{ width: size, height: size, objectFit: "cover" }} alt="" />
        )}
        {fit === "logo" && (
          <div
            style={{
              width: plate,
              height: plate,
              borderRadius: Math.round(plate * 0.22),
              background: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            { }
            <img
              src={dataUrl!}
              width={Math.round(plate * 0.8)}
              height={Math.round(plate * 0.8)}
              style={{ objectFit: "contain" }}
              alt=""
            />
          </div>
        )}
        {!fit && (
          <svg width={glyph} height={glyph} viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 9l1.5-5h15L21 9" />
            <path d="M3 9c0 1.66 1.34 3 3 3s3-1.34 3-3c0 1.66 1.34 3 3 3s3-1.34 3-3c0 1.66 1.34 3 3 3s3-1.34 3-3" />
            <path d="M5 12v8h14v-8" />
            <path d="M10 20v-5h4v5" />
          </svg>
        )}
      </div>
    ),
    {
      width: size,
      height: size,
      headers: { "Cache-Control": "public, max-age=86400" },
    }
  );
}
