import { logUserEvent } from "@/lib/user-events-server";
import { PLAN_LIMIT_HIT_EVENT } from "@/lib/user-events";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { DEMO_QR_PREFIX } from "@/lib/demo-qrcodes";
import { generateQRCode, normalizeMediaUrl } from "@/lib/utils";
import { userHasPaidFeatures } from "@/lib/subscription-utils";
import {
  qrcodeAccessWhere,
  establishmentAccessWhere,
  establishmentHasPaidFeatures,
} from "@/lib/establishment-access";
import { ensureQrStylePresets } from "@/lib/ensure-qr-style-presets";
import { ensureStickerPresets } from "@/lib/ensure-sticker-presets";
import { isBuiltInQrStyleTemplateId } from "@/lib/qr-code-templates";
import { isBuiltInStickerTemplateId } from "@/lib/builtin-sticker-templates";
import { invalidateScanCache, redis } from "@/lib/cache";
import { getAuthUserId, withCorsHeaders, corsOkResponse } from "@/lib/mobile-auth";
import { findRedirectUrlProblem, toHeaderSafeUrl } from "@/lib/redirect-url";
import { assertCanAssignLandingMode } from "@/lib/qr-mode-access";
import { canLinkContent, LINKED_CONTENT_NOT_FOUND } from "@/lib/linked-content-access";

export async function OPTIONS() {
  return corsOkResponse();
}

export async function GET(request: Request) {
  try {
  const userId = await getAuthUserId(request);
  if (!userId) {
    return withCorsHeaders(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  }
  const { searchParams } = new URL(request.url);
  const establishmentId = searchParams.get("establishmentId");
  const qrId = searchParams.get("id");

  const include = {
    establishment: {
      select: {
        name: true,
        id: true,
        pageModules: true,
        menu: {
          include: {
            items: { orderBy: { order: "asc" as const } },
          },
        },
        businessCard: { include: { contactMessenger: true } },
        wifiConfig: true,
        customPages: { orderBy: { createdAt: "asc" as const } },
      },
    },
    template: { select: { id: true, name: true } },
    qrStyleTemplate: { select: { id: true, name: true, layout: true } },
    businessCard: { include: { contactMessenger: true } },
    wifiConfig: true,
    fileAsset: true,
    customPage: true,
    menu: {
      include: {
        items: {
          orderBy: { order: "asc" as const },
        }
      }
    }
  };

  if (qrId) {
    const qrcode = await prisma.qRCode.findFirst({
      where: { id: qrId, ...qrcodeAccessWhere(userId) },
      include,
    });
    if (!qrcode) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const isPro = qrcode.establishmentId
      ? await establishmentHasPaidFeatures(qrcode.establishmentId)
      : await userHasPaidFeatures(userId);
    return withCorsHeaders(NextResponse.json({
      qrcode: { ...qrcode, centerLogoUrl: normalizeMediaUrl(qrcode.centerLogoUrl) },
      isPro,
    }));
  }

  const where: Record<string, unknown> = { ...qrcodeAccessWhere(userId) };
  if (establishmentId) {
    where.establishmentId = establishmentId;
  }

  const isPro = establishmentId
    ? await establishmentHasPaidFeatures(establishmentId)
    : await userHasPaidFeatures(userId);

  const qrcodes = await prisma.qRCode.findMany({
    where,
    include: {
      establishment: { select: { name: true } },
      template: { select: { id: true, name: true } },
    qrStyleTemplate: { select: { id: true, name: true, layout: true } },
      businessCard: { include: { contactMessenger: true } },
      wifiConfig: true,
      fileAsset: true,
      batch: { select: { id: true, masterCode: true, status: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return withCorsHeaders(NextResponse.json({
    qrcodes: qrcodes.map((q) => ({
      ...q,
      centerLogoUrl: normalizeMediaUrl(q.centerLogoUrl),
    })),
    isPro,
  }));
  } catch (e) {
    console.error("QR GET error:", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const userId = await getAuthUserId(request);
  if (!userId) {
    return withCorsHeaders(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  }
  const body = await request.json();
  const { code: bodyCode, establishmentId, label, redirectUrl, mode, formId, customSectionId } = body;

  let code: string | undefined;
  if (bodyCode?.trim()) {
    const trimmed = bodyCode.trim();
    code = trimmed;
    if (trimmed.startsWith(DEMO_QR_PREFIX)) {
      return NextResponse.json(
        { error: "Код пересекается с зарезервированным префиксом" },
        { status: 400 }
      );
    }
    const existing = await prisma.qRCode.findUnique({ where: { code: trimmed } });
    if (existing) {
      return NextResponse.json({ error: "QR-код с таким кодом уже существует" }, { status: 400 });
    }
  } else {
    for (let i = 0; i < 10; i++) {
      const candidate = generateQRCode();
      const exists = await prisma.qRCode.findUnique({ where: { code: candidate } });
      if (!exists) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      return NextResponse.json({ error: "Не удалось сгенерировать уникальный код" }, { status: 500 });
    }
    if (code.startsWith(DEMO_QR_PREFIX)) {
      return NextResponse.json(
        { error: "Сгенерированный код пересекается с зарезервированным префиксом" },
        { status: 500 }
      );
    }
  }

  if (establishmentId) {
    const establishment = await prisma.establishment.findFirst({
      where: { id: establishmentId, ...establishmentAccessWhere(userId) },
    });
    if (!establishment) {
      return NextResponse.json({ error: "Establishment not found" }, { status: 404 });
    }
  }

  const nextMode = mode || "REVIEW";
  const landingAccess = await assertCanAssignLandingMode({
    userId,
    establishmentId: establishmentId || null,
    nextMode,
    previousMode: null,
    grandfathered: false,
  });
  if (!landingAccess.ok) {
    logUserEvent(userId, PLAN_LIMIT_HIT_EVENT, { limit: "landing", via: "qr_create" });
    return withCorsHeaders(
      NextResponse.json(
        { error: landingAccess.error, upgradeRequired: landingAccess.upgradeRequired },
        { status: 403 }
      )
    );
  }

  const createData: Record<string, unknown> = {
    code,
    mode: nextMode,
    isActive: true,
    source: "DASHBOARD",
    user: { connect: { id: userId } },
  };
  if (label) createData.label = label;
  if (redirectUrl) {
    const redirectProblem = findRedirectUrlProblem(redirectUrl);
    if (redirectProblem) {
      return NextResponse.json({ error: redirectProblem }, { status: 400 });
    }
    createData.redirectUrl = toHeaderSafeUrl(redirectUrl) ?? redirectUrl;
  }
  if (establishmentId) {
    createData.establishment = { connect: { id: establishmentId } };
  }
  if (formId) {
    if (!(await canLinkContent("form", formId, { userId }))) {
      return NextResponse.json({ error: LINKED_CONTENT_NOT_FOUND.form }, { status: 404 });
    }
    createData.form = { connect: { id: formId } };
  }
  // QR сразу на свой раздел (страница из блоков в «Страницах» проекта) — тот же доступ, что в PUT.
  if (typeof customSectionId === "string" && customSectionId) {
    if (!(await canLinkContent("customPage", customSectionId, { userId }))) {
      return NextResponse.json({ error: LINKED_CONTENT_NOT_FOUND.customPage }, { status: 404 });
    }
    createData.customPage = { connect: { id: customSectionId } };
  }

  const qrcode = await prisma.qRCode.create({
    data: createData as Parameters<typeof prisma.qRCode.create>[0]["data"],
  });

  return withCorsHeaders(NextResponse.json({ qrcode }));
}

export async function PUT(request: Request) {
  try {
    const userId = await getAuthUserId(request);
    if (!userId) {
      return withCorsHeaders(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
    }
    const body = await request.json();
    const { id, label, establishmentId, redirectUrl, mode, isActive, templateId, qrStyleTemplateId, businessCardId, wifiConfigId, fileAssetId, menuId, centerText, centerLogoUrl, customSectionId, tipsType, tipsPhone, tipsBankName, formId } = body;

    if (!id) {
      return NextResponse.json({ error: "ID required" }, { status: 400 });
    }

    const qrcode = await prisma.qRCode.findFirst({
      where: { id, ...qrcodeAccessWhere(userId) },
    });

    if (!qrcode) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (establishmentId) {
      const est = await prisma.establishment.findFirst({
        where: { id: establishmentId, ...establishmentAccessWhere(userId) },
      });
      if (!est) {
        return NextResponse.json({ error: "Establishment not found" }, { status: 404 });
      }
    }

    if (mode !== undefined) {
      const landingAccess = await assertCanAssignLandingMode({
        userId,
        establishmentId: establishmentId ?? qrcode.establishmentId,
        nextMode: mode,
        previousMode: qrcode.mode,
        grandfathered: qrcode.landingGrandfathered,
      });
      if (!landingAccess.ok) {
        logUserEvent(userId, PLAN_LIMIT_HIT_EVENT, { limit: "landing", via: "qr_mode_switch" });
        return withCorsHeaders(
          NextResponse.json(
            { error: landingAccess.error, upgradeRequired: landingAccess.upgradeRequired },
            { status: 403 }
          )
        );
      }
    }

    // Подключаем только своё: объекты проектов с доступом, свои или владельца QR.
    const linkOwners = [qrcode.userId];
    const linkChecks = [
      ["menu", menuId],
      ["businessCard", businessCardId],
      ["wifiConfig", wifiConfigId],
      ["fileAsset", fileAssetId],
      ["customPage", customSectionId],
      ["form", formId],
    ] as const;
    for (const [kind, linkId] of linkChecks) {
      if (!linkId) continue;
      if (!(await canLinkContent(kind, linkId, { userId, ownerUserIds: linkOwners }))) {
        return NextResponse.json({ error: LINKED_CONTENT_NOT_FOUND[kind] }, { status: 404 });
      }
    }

    const data: Record<string, unknown> = {};
    if (label !== undefined) data.label = label || null;
    if (redirectUrl !== undefined) {
      const redirectProblem = redirectUrl ? findRedirectUrlProblem(redirectUrl) : null;
      if (redirectProblem) {
        return NextResponse.json({ error: redirectProblem }, { status: 400 });
      }
      data.redirectUrl = redirectUrl ? toHeaderSafeUrl(redirectUrl) ?? redirectUrl : null;
    }
    if (mode !== undefined) data.mode = mode;
    if (isActive !== undefined) data.isActive = isActive;
    if (establishmentId !== undefined) {
      if (establishmentId) {
        data.establishment = { connect: { id: establishmentId } };
      } else {
        data.establishment = { disconnect: true };
      }
    }
    if (templateId !== undefined) {
      if (templateId) {
        if (isBuiltInStickerTemplateId(templateId)) {
          await ensureStickerPresets();
        }
        data.template = { connect: { id: templateId } };
      } else {
        data.template = { disconnect: true };
      }
    }
    if (qrStyleTemplateId !== undefined) {
      if (qrStyleTemplateId) {
        if (typeof qrStyleTemplateId !== "string") {
          return NextResponse.json({ error: "Некорректный стиль QR" }, { status: 400 });
        }
        if (isBuiltInQrStyleTemplateId(qrStyleTemplateId)) {
          await ensureQrStylePresets(qrStyleTemplateId);
        }
        // Стиль — встроенный (публичный) или свой: свой пользователя либо владельца QR (участник проекта).
        const style = await prisma.template.findFirst({
          where: {
            id: qrStyleTemplateId,
            OR: [{ isPublic: true }, { userId: { in: [userId, qrcode.userId].filter(Boolean) as string[] } }],
          },
          select: { id: true },
        });
        if (!style) {
          return NextResponse.json({ error: "Стиль QR не найден" }, { status: 400 });
        }
        data.qrStyleTemplate = { connect: { id: qrStyleTemplateId } };
      } else {
        data.qrStyleTemplate = { disconnect: true };
      }
    }
    if (businessCardId !== undefined) {
      if (businessCardId) {
        data.businessCard = { connect: { id: businessCardId } };
      } else {
        data.businessCard = { disconnect: true };
      }
    }
    if (wifiConfigId !== undefined) {
      if (wifiConfigId) {
        data.wifiConfig = { connect: { id: wifiConfigId } };
      } else {
        data.wifiConfig = { disconnect: true };
      }
    }
    if (fileAssetId !== undefined) {
      if (fileAssetId) {
        data.fileAsset = { connect: { id: fileAssetId } };
      } else {
        data.fileAsset = { disconnect: true };
      }
    }
    if (menuId !== undefined) {
      if (menuId) {
        data.menu = { connect: { id: menuId } };
      } else {
        data.menu = { disconnect: true };
      }
    }
    if (centerText !== undefined) data.centerText = centerText || null;
    if (centerLogoUrl !== undefined) {
      data.centerLogoUrl = centerLogoUrl ? normalizeMediaUrl(centerLogoUrl) : null;
    }
    if (tipsType !== undefined) data.tipsType = tipsType || null;
    if (tipsPhone !== undefined) data.tipsPhone = tipsPhone || null;
    if (tipsBankName !== undefined) data.tipsBankName = tipsBankName || null;
    if (customSectionId !== undefined) {
      if (customSectionId) {
        data.customPage = { connect: { id: customSectionId } };
      } else {
        data.customPage = { disconnect: true };
      }
    }
    if (formId !== undefined) {
      if (formId) {
        data.form = { connect: { id: formId } };
      } else {
        data.form = { disconnect: true };
      }
    }

    if (qrcode.source === "DASHBOARD") {
      data.isActive = true;
    }

    const updated = await prisma.qRCode.update({
      where: { id },
      data,
    });

    invalidateScanCache(qrcode.code).catch(() => {});

    logUserEvent(userId, "dash.qr_updated", {
      qrCodeId: updated.id,
      mode: updated.mode,
      ...(updated.mode !== qrcode.mode ? { fromMode: qrcode.mode } : {}),
      fields: Object.keys(body).filter((k) => k !== "id").slice(0, 20),
    });

    return withCorsHeaders(NextResponse.json({ qrcode: updated }));
  } catch (e) {
    console.error("QR PUT error:", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const userId = await getAuthUserId(request);
  if (!userId) {
    return withCorsHeaders(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return withCorsHeaders(NextResponse.json({ error: "Укажите QR-код" }, { status: 400 }));
  }

  const qrcode = await prisma.qRCode.findFirst({
    where: { id, ...qrcodeAccessWhere(userId) },
    select: { id: true, code: true },
  });
  if (!qrcode) {
    return withCorsHeaders(NextResponse.json({ error: "Not found" }, { status: 404 }));
  }

  await prisma.qRCode.delete({ where: { id: qrcode.id } });
  invalidateScanCache(qrcode.code).catch(() => {});
  redis?.del(`scan:count:${qrcode.id}`).catch(() => {});

  return withCorsHeaders(NextResponse.json({ ok: true }));
}
