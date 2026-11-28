/**
 * Серверная часть «страниц из блоков»: проверка блоков и формы-хранилища голосований.
 *
 * Голосование — системная форма проекта (`preset: page_poll`) с одним полем radio/multi.
 * Голос — обычная `FormSubmission`: работают лимит частоты, кэш и удаление вместе с проектом.
 * Такие формы не видны в списке форм, голоса — во «Входящих», в лимите FREE и в уведомлениях.
 */
import prisma from "@/lib/prisma";
import { parsePageBlocks, serializePageBlocks, type PageBlock } from "@/lib/page-blocks";

export const PAGE_POLL_FORM_PRESET = "page_poll";

/** Системные формы, которые не показываются в редакторе форм. */
export const HIDDEN_FORM_PRESETS = ["business_card_contact", PAGE_POLL_FORM_PRESET] as const;

type PollBlock = Extract<PageBlock, { type: "poll" }>;

async function upsertPollForm(establishmentId: string, block: PollBlock, existingIds: Set<string>): Promise<string> {
  const fieldData = {
    label: block.question,
    type: block.multiple ? "multi" : "radio",
    required: true,
    options: block.options,
    order: 0,
  };
  if (block.formId && existingIds.has(block.formId)) {
    const form = await prisma.form.update({
      where: { id: block.formId },
      data: { title: block.question.slice(0, 200) },
      select: { id: true, fields: { select: { id: true }, orderBy: { order: "asc" }, take: 1 } },
    });
    const field = form.fields[0];
    if (field) await prisma.formField.update({ where: { id: field.id }, data: fieldData });
    else await prisma.formField.create({ data: { ...fieldData, formId: form.id } });
    return form.id;
  }
  const created = await prisma.form.create({
    data: {
      establishment: { connect: { id: establishmentId } },
      title: block.question.slice(0, 200),
      submitLabel: "Голосовать",
      successMessage: "Спасибо, ваш голос учтён!",
      preset: PAGE_POLL_FORM_PRESET,
      enabled: true,
      fields: { create: [fieldData] },
    },
    select: { id: true },
  });
  return created.id;
}

/**
 * Готовит `content` страницы из блоков к сохранению: нормализует, привязывает голосования
 * к формам-хранилищам, отбрасывает чужие формы. Ошибка — текст для владельца (400).
 */
export async function preparePageBlocksContent(
  establishmentId: string,
  rawContent: unknown,
): Promise<{ ok: true; content: string } | { ok: false; error: string }> {
  // Недозаполненное голосование (шаблон, черновик) не ошибка: форма-хранилище заведётся,
  // когда появятся вопрос и два варианта, а до тех пор гость блок не видит.
  const doc = parsePageBlocks(rawContent);

  const referenced = doc.blocks
    .filter((b): b is Extract<PageBlock, { type: "poll" | "form" }> => b.type === "poll" || b.type === "form")
    .map((b) => b.formId)
    .filter(Boolean);
  const own = referenced.length
    ? await prisma.form.findMany({
        where: { id: { in: referenced }, establishmentId },
        select: { id: true, preset: true },
      })
    : [];
  const pollForms = new Set(own.filter((f) => f.preset === PAGE_POLL_FORM_PRESET).map((f) => f.id));
  const regularForms = new Set(
    own.filter((f) => !HIDDEN_FORM_PRESETS.includes(f.preset as (typeof HIDDEN_FORM_PRESETS)[number])).map((f) => f.id),
  );

  const blocks: PageBlock[] = [];
  for (const b of doc.blocks) {
    if (b.type === "poll") {
      const ready = !!b.question && b.options.length >= 2;
      const formId = ready
        ? await upsertPollForm(establishmentId, b, pollForms)
        : pollForms.has(b.formId)
          ? b.formId
          : "";
      blocks.push({ ...b, formId });
    } else if (b.type === "form") {
      blocks.push({ ...b, formId: regularForms.has(b.formId) ? b.formId : "" });
    } else {
      blocks.push(b);
    }
  }
  return { ok: true, content: serializePageBlocks({ v: 1, blocks }) };
}

/** Итоги голосования для гостя — только если на странице проекта включён показ итогов. */
export async function pollResults(formId: string, opts: { owner?: boolean } = {}) {
  const form = await prisma.form.findUnique({
    where: { id: formId },
    select: {
      id: true,
      preset: true,
      establishmentId: true,
      fields: { select: { id: true, options: true }, orderBy: { order: "asc" }, take: 1 },
    },
  });
  if (!form || form.preset !== PAGE_POLL_FORM_PRESET || !form.fields[0]) return null;

  if (!opts.owner) {
    const pages = await prisma.customPage.findMany({
      where: { establishmentId: form.establishmentId, type: "BLOCKS", enabled: true },
      select: { content: true },
    });
    const visible = pages.some((p) =>
      parsePageBlocks(p.content).blocks.some((b) => b.type === "poll" && b.formId === formId && b.showResults),
    );
    if (!visible) return null;
  }

  const field = form.fields[0];
  const options = Array.isArray(field.options) ? (field.options as unknown[]).filter((o): o is string => typeof o === "string") : [];
  const counts = new Map(options.map((o) => [o, 0]));
  let total = 0;
  // Голосов немного (страница проекта), считаем в памяти — значения в JSON.
  const rows = await prisma.formSubmission.findMany({
    where: { formId },
    select: { values: true },
    take: 20000,
    orderBy: { createdAt: "desc" },
  });
  for (const row of rows) {
    const v = (row.values as Record<string, unknown> | null)?.[field.id];
    const picked = Array.isArray(v) ? v : [v];
    let counted = false;
    for (const p of picked) {
      if (typeof p === "string" && counts.has(p)) {
        counts.set(p, (counts.get(p) ?? 0) + 1);
        counted = true;
      }
    }
    if (counted) total++;
  }
  return { fieldId: field.id, options: options.map((o) => ({ label: o, votes: counts.get(o) ?? 0 })), total };
}
