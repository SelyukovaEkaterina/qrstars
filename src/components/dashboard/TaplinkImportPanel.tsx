"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import type { CardGalleryItem, CardService, CardSocialLink } from "@/lib/business-card";

/** Черновик визитки из `POST /api/import/taplink`. */
export interface TaplinkImportedCard {
  fullName: string;
  title: string | null;
  about: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  workHours: string | null;
  whatsapp: string | null;
  telegram: string | null;
  maxUrl: string | null;
  services: CardService[];
  socialLinks: CardSocialLink[];
  avatarUrl: string | null;
  gallery: CardGalleryItem[];
}

export interface TaplinkImportResult {
  card: TaplinkImportedCard;
  imported: string[];
  skipped: string[];
  sourceUrl: string;
}

interface TaplinkImportPanelProps {
  from: "wizard" | "editor";
  onImported: (result: TaplinkImportResult) => void;
  /** Ссылка из адреса (`?taplink=`): подставляется и переносится сразу. */
  initialUrl?: string;
  compact?: boolean;
}

export default function TaplinkImportPanel({ from, onImported, initialUrl = "", compact = false }: TaplinkImportPanelProps) {
  const [open, setOpen] = useState(!compact || !!initialUrl);
  const [url, setUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<TaplinkImportResult | null>(null);
  const autoRan = useRef(false);

  const run = async (value: string) => {
    if (!value.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/import/taplink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: value, from }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        setError(json.error || "Не удалось перенести страницу");
        return;
      }
      const result = json as TaplinkImportResult;
      setDone(result);
      onImported(result);
    } catch {
      setError("Ошибка соединения");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!initialUrl || autoRan.current) return;
    autoRan.current = true;
    void run(initialUrl);
    // Один раз при открытии по ссылке `?taplink=`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 px-4 py-3 text-left text-sm text-indigo-900 hover:bg-indigo-50"
      >
        <Download className="h-4 w-4 shrink-0 text-indigo-600" />
        <span>
          <strong>Есть страница на Taplink?</strong> Перенесём текст, ссылки, мессенджеры, цены и фото за минуту
        </span>
      </button>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
      <div>
        <p className="text-sm font-semibold text-gray-900">Перенести с Taplink</p>
        <p className="mt-0.5 text-xs text-gray-600">
          Вставьте ссылку на свою страницу — заполним визитку: имя, фото, описание, ссылки, мессенджеры, цены и фото работ.
          Перед сохранением всё можно поправить.
        </p>
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          void run(url);
        }}
      >
        <div className="flex-1">
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="taplink.cc/ваша_страница"
            inputMode="url"
            autoComplete="off"
            error={error || undefined}
          />
        </div>
        <Button type="submit" disabled={loading || !url.trim()} className="shrink-0">
          {loading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}
          {loading ? "Переносим…" : "Перенести"}
        </Button>
      </form>
      {done && (
        <div className="rounded-lg bg-white px-3 py-2 text-xs leading-relaxed text-gray-700">
          <p>
            ✅ Перенесли: {done.imported.length ? done.imported.join(", ") : "почти ничего — страница пустая"}.
            {from === "editor" ? " Проверьте поля и нажмите «Сохранить»." : ""}
          </p>
          {done.skipped.length > 0 && (
            <p className="mt-1 text-gray-500">
              Не переносятся: {done.skipped.join(", ")} — добавьте вручную, если нужно.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
