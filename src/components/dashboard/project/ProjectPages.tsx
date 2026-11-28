"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, Loader2, Pencil, Plus, QrCode, Trash2, X } from "lucide-react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import BlocksPageEditor, { type BlocksPageData } from "@/components/dashboard/BlocksPageEditor";
import {
  PAGE_BLOCK_META,
  PAGE_TEMPLATES,
  pageBlocksHaveContent,
  pageTemplateDoc,
  parsePageBlocks,
  serializePageBlocks,
  type PageTemplate,
} from "@/lib/page-blocks";
import { projectPagePath, projectQrPath } from "@/lib/project-routes";
import { scanUrlForCode } from "@/lib/utils";
import { trackEvent } from "@/lib/track-event";

interface ApiPage {
  id: string;
  menuItemLabel: string;
  title: string;
  content: string;
  type: string;
  icon: string | null;
  enabled: boolean;
}

interface ApiQr {
  id: string;
  code: string;
  label: string | null;
  mode: string;
  customPageId?: string | null;
}

/**
 * «Страницы» проекта: страницы из блоков (программа, спикеры, голосование, FAQ…).
 * Работает на любом тарифе: у страницы свой QR (`CUSTOM_SECTION`). На микросайте (PRO) те же
 * страницы становятся разделами.
 */
export default function ProjectPages({ projectId }: { projectId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pages, setPages] = useState<ApiPage[]>([]);
  const [qrcodes, setQrcodes] = useState<ApiQr[]>([]);
  const [forms, setForms] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(() => searchParams.get("page"));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [editorVersion, setEditorVersion] = useState(0);

  const load = useCallback(async () => {
    const [pagesRes, qrRes, formsRes] = await Promise.all([
      fetch(`/api/custom-pages?establishmentId=${projectId}`).then((r) => r.json()),
      fetch(`/api/qrcodes?establishmentId=${projectId}`).then((r) => r.json()),
      fetch(`/api/forms?establishmentId=${projectId}`).then((r) => r.json()),
    ]);
    setPages((pagesRes.customPages ?? []).filter((p: ApiPage) => p.type === "BLOCKS"));
    setQrcodes((qrRes.qrcodes ?? []).filter((q: ApiQr) => q.mode === "CUSTOM_SECTION" && q.customPageId));
    setForms(
      (formsRes.forms ?? [])
        .filter((f: { enabled: boolean }) => f.enabled)
        .map((f: { id: string; title: string }) => ({ id: f.id, title: f.title })),
    );
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await load();
      } catch {
        if (!cancelled) setError("Не удалось загрузить страницы");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  const createPage = async (t: PageTemplate) => {
    setBusy(`create:${t.id}`);
    setError("");
    try {
      const res = await fetch("/api/custom-pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          establishmentId: projectId,
          type: "BLOCKS",
          menuItemLabel: t.menuItemLabel,
          title: t.menuItemLabel,
          icon: t.icon,
          content: serializePageBlocks(pageTemplateDoc(t.id)),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось создать страницу");
      trackEvent("dash.blocks_page_created", { template: t.id, from: "pages" });
      setPickerOpen(false);
      await load();
      setEditingId(data.customPage.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось создать страницу");
    } finally {
      setBusy(null);
    }
  };

  const savePage = async (data: BlocksPageData) => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/custom-pages", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Не удалось сохранить");
      setPages((prev) => prev.map((p) => (p.id === data.id ? { ...p, ...body.customPage } : p)));
      setEditorVersion((v) => v + 1);
      setSavedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  };

  const createQr = async (page: ApiPage) => {
    setBusy(`qr:${page.id}`);
    setError("");
    try {
      const res = await fetch("/api/qrcodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ establishmentId: projectId, mode: "CUSTOM_SECTION", customSectionId: page.id, label: page.menuItemLabel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось создать QR-код");
      router.push(`${projectQrPath(projectId, data.qrcode.id)}?welcome=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось создать QR-код");
      setBusy(null);
    }
  };

  const deletePage = async (page: ApiPage) => {
    const linked = qrcodes.filter((q) => q.customPageId === page.id).length;
    const warning = linked
      ? `Страница «${page.menuItemLabel}» привязана к ${linked} QR — они покажут «Страница не найдена». Удалить?`
      : `Удалить страницу «${page.menuItemLabel}»?`;
    if (!window.confirm(warning)) return;
    setBusy(`delete:${page.id}`);
    await fetch(`/api/custom-pages?id=${page.id}`, { method: "DELETE" });
    if (editingId === page.id) setEditingId(null);
    await load();
    setBusy(null);
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Страницы</h1>
          <p className="mt-1 text-gray-500">
            Программа мероприятия, спикеры, голосование, частые вопросы — соберите страницу из блоков и дайте на неё QR.
          </p>
        </div>
        <Button onClick={() => setPickerOpen((v) => !v)}>
          {pickerOpen ? <X className="mr-1 h-4 w-4" /> : <Plus className="mr-1 h-4 w-4" />}
          {pickerOpen ? "Закрыть" : "Новая страница"}
        </Button>
      </div>

      {error && <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {(pickerOpen || pages.length === 0) && (
        <Card>
          <h2 className="mb-1 font-semibold text-gray-900">С чего начать</h2>
          <p className="mb-4 text-sm text-gray-500">Блоки можно добавить, убрать и поменять местами после создания.</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {PAGE_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => void createPage(t)}
                disabled={busy !== null}
                className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-white p-3 text-left hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-60"
              >
                <span className="text-xl leading-none" aria-hidden>
                  {busy === `create:${t.id}` ? "⏳" : t.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-gray-900">{t.name}</span>
                  <span className="block text-xs leading-snug text-gray-500">{t.description}</span>
                </span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {pages.length > 0 && (
        <div className="space-y-3">
          {pages.map((p) => {
            const linkedQrs = qrcodes.filter((q) => q.customPageId === p.id);
            const isEditing = p.id === editingId;
            const blocks = parsePageBlocks(p.content).blocks;
            const ready = pageBlocksHaveContent(p.content);
            return (
              <Card key={p.id} className={isEditing ? "ring-2 ring-indigo-200" : undefined}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg leading-none" aria-hidden>{p.icon || "🧩"}</span>
                      <h3 className="font-semibold text-gray-900">{p.menuItemLabel}</h3>
                      {!ready && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Пока пустая</span>}
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {blocks.length ? blocks.map((b) => PAGE_BLOCK_META[b.type].label).join(" · ") : "Нет блоков"}
                      {linkedQrs.length > 0 && (
                        <>
                          {" "}
                          · QR:{" "}
                          {linkedQrs.map((q, i) => (
                            <span key={q.id}>
                              {i > 0 && ", "}
                              <Link href={projectQrPath(projectId, q.id)} className="text-indigo-600 hover:underline">
                                {q.label || q.code}
                              </Link>
                            </span>
                          ))}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setEditingId(isEditing ? null : p.id)}>
                      <Pencil className="mr-1 h-4 w-4" />
                      {isEditing ? "Свернуть" : "Редактировать"}
                    </Button>
                    {linkedQrs.length === 0 ? (
                      <Button size="sm" onClick={() => void createQr(p)} disabled={busy !== null}>
                        {busy === `qr:${p.id}` ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <QrCode className="mr-1 h-4 w-4" />}
                        Создать QR
                      </Button>
                    ) : (
                      <a
                        href={scanUrlForCode(linkedQrs[0].code)}
                        target="_blank"
                        rel="noopener"
                        className="inline-flex h-9 items-center rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
                      >
                        <ExternalLink className="mr-1 h-4 w-4" />
                        Как видит гость
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void deletePage(p)}
                      disabled={busy !== null}
                      className="inline-flex h-9 items-center rounded-lg px-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                      title="Удалить страницу"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <div className="mt-4 border-t border-gray-100 pt-4">
                    <BlocksPageEditor
                      key={`${p.id}-${editorVersion}`}
                      initialData={p}
                      forms={forms}
                      saving={saving}
                      onSave={savePage}
                    />
                    {savedAt && !saving && <p className="mt-2 text-right text-xs text-green-700">Сохранено</p>}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <p className="text-xs text-gray-500">
        Если у проекта есть микросайт, страницы появятся на нём отдельными разделами — порядок меняется в{" "}
        <Link href={projectPagePath(projectId)} className="text-indigo-600 hover:underline">
          редакторе микросайта
        </Link>
        .
      </p>
    </div>
  );
}
