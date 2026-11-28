import { PAGE_POLL_FORM_PRESET } from "@/lib/page-blocks-server";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { establishmentAccessWhere } from "@/lib/establishment-access";
import { formQuotaForOwner, lockedSubmissionIds, maskLockedSubmission } from "@/lib/form-limits";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = (session.user as Record<string, unknown>).id as string;
  const { id: establishmentId } = await context.params;

  const est = await prisma.establishment.findFirst({
    where: { id: establishmentId, ...establishmentAccessWhere(userId) },
    select: { id: true, name: true, userId: true },
  });
  if (!est) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const formId = searchParams.get("formId");
  const unreadOnly = searchParams.get("unread") === "true";
  const dateFrom = searchParams.get("dateFrom");
  const dateTo = searchParams.get("dateTo");
  const search = searchParams.get("search")?.trim();
  const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);
  const pageParam = parseInt(searchParams.get("page") || "1");
  const offset = (pageParam - 1) * limit;

  // Голоса со страниц микросайта — не заявки: их итоги в редакторе страницы.
  const notPollVote = { OR: [{ preset: null }, { preset: { not: PAGE_POLL_FORM_PRESET } }] };
  const where: Prisma.FormSubmissionWhereInput = {
    form: { establishmentId, ...notPollVote },
  };

  if (formId) where.formId = formId;
  if (unreadOnly) where.isRead = false;

  if (dateFrom || dateTo) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (dateFrom) createdAt.gte = new Date(dateFrom);
    if (dateTo) {
      const to = new Date(dateTo);
      to.setHours(23, 59, 59, 999);
      createdAt.lte = to;
    }
    where.createdAt = createdAt;
  }

  if (search) {
    where.OR = [
      { guestIp: { contains: search, mode: "insensitive" } },
      { form: { title: { contains: search, mode: "insensitive" } } },
      {
        qrCode: {
          OR: [
            { label: { contains: search, mode: "insensitive" } },
            { code: { contains: search, mode: "insensitive" } },
          ],
        },
      },
    ];
  }

  const [submissions, total, unreadCount, forms] = await Promise.all([
    prisma.formSubmission.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
      include: {
        form: {
          select: {
            id: true,
            title: true,
            preset: true,
            fields: { orderBy: { order: "asc" }, select: { id: true, label: true, type: true } },
          },
        },
        qrCode: { select: { id: true, code: true, label: true } },
      },
    }),
    prisma.formSubmission.count({ where }),
    prisma.formSubmission.count({
      where: { form: { establishmentId }, isRead: false },
    }),
    prisma.form.findMany({
      where: { establishmentId, ...notPollVote },
      select: { id: true, title: true, _count: { select: { submissions: true } } },
      orderBy: { title: "asc" },
    }),
  ]);

  const [locked, quota] = await Promise.all([
    lockedSubmissionIds(
      est.userId,
      submissions.map((s) => ({ id: s.id, createdAt: s.createdAt, formPreset: s.form.preset }))
    ),
    formQuotaForOwner(est.userId),
  ]);

  const page = pageParam;
  return NextResponse.json({
    submissions: submissions.map((s) => maskLockedSubmission(s, locked)),
    quota,
    total,
    unreadCount,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    forms,
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = (session.user as Record<string, unknown>).id as string;
  const { id: establishmentId } = await context.params;
  const body = await request.json();
  const { submissionIds, markAllRead } = body as {
    submissionIds?: string[];
    markAllRead?: boolean;
  };

  const est = await prisma.establishment.findFirst({
    where: { id: establishmentId, ...establishmentAccessWhere(userId) },
    select: { id: true },
  });
  if (!est) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (markAllRead) {
    await prisma.formSubmission.updateMany({
      where: { form: { establishmentId }, isRead: false },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true });
  }

  if (!submissionIds?.length) {
    return NextResponse.json({ error: "submissionIds required" }, { status: 400 });
  }

  await prisma.formSubmission.updateMany({
    where: {
      id: { in: submissionIds },
      form: { establishmentId },
    },
    data: { isRead: true },
  });

  return NextResponse.json({ ok: true });
}
