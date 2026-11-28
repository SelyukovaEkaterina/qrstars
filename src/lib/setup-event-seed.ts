import type { Prisma } from "@/generated/prisma/client";
import { getPreset } from "@/lib/form-config";
import { formCreateFromPreset } from "@/lib/form-create";
import {
  formModuleKey,
  pageModulesToJson,
  parseModuleOrder,
  parseModuleTypes,
  type PageModules,
} from "@/lib/page-modules";
import type { EventStarter } from "@/lib/setup-starter-event";

/** Встроенные блоки микросайта мероприятию не нужны: меню, отзывы, Wi‑Fi, чаевые. */
const EVENT_PAGE_MODULES: PageModules = {
  menu: false,
  review: false,
  businessCard: false,
  wifi: false,
  tips: false,
};

/**
 * Кладёт микросайт мероприятия в проект: форма регистрации и страницы из мастера
 * («О мероприятии» — HTML, программа и люди — страницы из блоков).
 *
 * `fresh` — проект создан только что: регистрация первой (она же кнопка первого экрана),
 * встроенные блоки выключены, оформление — из шаблона. В существующем проекте разделы
 * мероприятия добавляются в конец, оформление и подзаголовок не трогаем.
 */
export async function seedEventMicrosite(
  tx: Prisma.TransactionClient,
  establishmentId: string,
  starter: EventStarter,
  opts: { fresh: boolean; address?: string | null },
): Promise<{ formId: string }> {
  const preset = getPreset("event_registration")!;
  const form = await tx.form.create({
    data: {
      establishment: { connect: { id: establishmentId } },
      ...formCreateFromPreset(preset, { title: null, enabled: true }),
    },
    select: { id: true },
  });

  const pageKeys: string[] = [];
  for (const page of starter.pages) {
    const created = await tx.customPage.create({
      data: {
        establishmentId,
        type: page.type,
        menuItemLabel: page.menuItemLabel,
        title: page.title,
        content: page.content,
        icon: page.icon,
        enabled: true,
      },
      select: { id: true },
    });
    pageKeys.push(`custom-${created.id}`);
  }

  const current = await tx.establishment.findUnique({
    where: { id: establishmentId },
    select: { moduleOrder: true, moduleTypes: true, address: true },
  });
  const formKey = formModuleKey(form.id);
  const moduleTypes = {
    ...parseModuleTypes(current?.moduleTypes),
    [formKey]: { type: "form" as const, instanceId: form.id },
  };
  // Без сохранённого порядка новые ключи и так встанут после существующих блоков.
  const existingOrder = opts.fresh ? null : parseModuleOrder(current?.moduleOrder);
  const moduleOrder = opts.fresh
    ? [formKey, ...pageKeys]
    : existingOrder
      ? [...existingOrder, ...pageKeys, formKey]
      : undefined;

  await tx.establishment.update({
    where: { id: establishmentId },
    data: {
      moduleTypes: moduleTypes as unknown as Prisma.InputJsonValue,
      ...(moduleOrder ? { moduleOrder } : {}),
      ...(opts.fresh
        ? {
            pageModules: pageModulesToJson(EVENT_PAGE_MODULES) as unknown as Prisma.InputJsonValue,
            landingSubtitle: starter.subtitle,
            siteTemplate: starter.template.siteTemplate,
            brandColor: starter.template.brandColor,
            pageAppearance: starter.template.pageAppearance,
          }
        : {}),
      ...(opts.address && (opts.fresh || !current?.address) ? { address: opts.address } : {}),
    },
  });

  return { formId: form.id };
}
