import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { establishmentAccessWhere } from "@/lib/establishment-access";
import { pollResults } from "@/lib/page-blocks-server";

type RouteContext = { params: Promise<{ formId: string }> };

/**
 * Итоги голосования со страницы микросайта.
 * Гостю — только если в блоке включён показ итогов; владельцу и команде — всегда.
 */
export async function GET(_request: Request, context: RouteContext) {
  const { formId } = await context.params;
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(formId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let owner = false;
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (userId) {
    const form = await prisma.form.findFirst({
      where: { id: formId, establishment: establishmentAccessWhere(userId) },
      select: { id: true },
    });
    owner = !!form;
  }

  const results = await pollResults(formId, { owner });
  if (!results) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(results, { headers: { "Cache-Control": "no-store" } });
}
