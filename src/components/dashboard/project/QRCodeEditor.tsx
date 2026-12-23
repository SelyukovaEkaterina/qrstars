"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useParams } from "next/navigation";
import { useLockedProjectId } from "@/components/dashboard/ProjectScope";
import {
  UNASSIGNED_PROJECT_ID,
  isUnassignedProjectId,
  projectFormsPath,
  projectPagePath,
  projectCardPath,
  projectQrPath,
  projectQrcodesPath,
  projectSettingsPath,
} from "@/lib/project-routes";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import FileAssetEditor, { type FileAssetData } from "@/components/dashboard/FileAssetEditor";
import RoutingPreview, {
  type LandingPreviewPayload,
} from "@/components/dashboard/RoutingPreview";
import LandingProPaywall from "@/components/dashboard/LandingProPaywall";
import type { MenuData } from "@/components/dashboard/MenuEditor";
import {
  modeToRouting,
  routingToMode,
  ROUTING_GROUPS,
  BUILTIN_SECTION_OPTIONS,
  MODE_LABELS,
  isBuiltinSection,
  customSectionIdToTarget,
  formIdToTarget,
  targetToFormId,
  targetToCustomPageId,
  type RoutingGroup,
  type SectionTarget,
  type QRMode,
} from "@/lib/qr-routing";
import { parsePageModules, type PageModules } from "@/lib/page-modules";
import { defaultReviewRoutingFor, parseReviewRouting, starsMissingPlatformLinks } from "@/lib/review-routing";

function landingPreviewFromEstablishment(est: Record<string, unknown>): LandingPreviewPayload {
  const bc = est.businessCard as LandingPreviewPayload["businessCard"] | null | undefined;
  const wifi = est.wifiConfig as LandingPreviewPayload["wifiConfig"] | null | undefined;
  const customPages = (est.customPages as LandingPreviewPayload["customPages"]) || [];
  return {
    pageModules: parsePageModules(est.pageModules),
    moduleOrder: Array.isArray(est.moduleOrder) ? (est.moduleOrder as LandingPreviewPayload["moduleOrder"]) : null,
    moduleLabels: (est.moduleLabels as LandingPreviewPayload["moduleLabels"]) || undefined,
    moduleIcons: (est.moduleIcons as LandingPreviewPayload["moduleIcons"]) || undefined,
    moduleTypes: (est.moduleTypes as LandingPreviewPayload["moduleTypes"]) || undefined,
    menu: (est.menu as MenuData | null) ?? null,
    businessCard: bc?.id
      ? {
          ...bc,
          socialLinks: Array.isArray(bc.socialLinks) ? bc.socialLinks : [],
        }
      : null,
    wifiConfig: wifi?.id ? wifi : null,
    customPages: customPages.map((p) => ({
      id: p.id,
      menuItemLabel: p.menuItemLabel,
      title: p.title || p.menuItemLabel,
      content: p.content || "",
      type: p.type || "HTML",
      url: p.url,
      icon: p.icon,
      enabled: !!p.enabled,
      fileAsset: p.fileAsset,
    })),
    reviewRouting: est.reviewRouting
      ? parseReviewRouting(est.reviewRouting)
      : defaultReviewRoutingFor({
          yandexMapsUrl: (est.yandexMapsUrl as string | null) ?? null,
          twoGisUrl: (est.twoGisUrl as string | null) ?? null,
        }),
    brandColor: (est.brandColor as string | null) ?? null,
    pageAppearance: (est.pageAppearance as string | null) ?? null,
    logoUrl: (est.logoUrl as string | null) ?? null,
    coverUrl: (est.coverUrl as string | null) ?? null,
    landingSubtitle: (est.landingSubtitle as string | null) ?? null,
    yandexMapsUrl: (est.yandexMapsUrl as string | null) ?? null,
    twoGisUrl: (est.twoGisUrl as string | null) ?? null,
    avitoUrl: (est.avitoUrl as string | null) ?? null,
    address: (est.address as string | null) ?? null,
    phone: (est.phone as string | null) ?? null,
    workingHours: est.workingHours ?? null,
    landingTipsType: (est.landingTipsType as string | null) ?? null,
    landingTipsPhone: (est.landingTipsPhone as string | null) ?? null,
    landingTipsBankName: (est.landingTipsBankName as string | null) ?? null,
    landingTipsUrl: (est.landingTipsUrl as string | null) ?? null,
    tipsEmployees: (est.tipsEmployees as LandingPreviewPayload["tipsEmployees"]) || undefined,
    extraMenus: (est.extraMenus as MenuData[]) || undefined,
    extraBusinessCards: (est.extraBusinessCards as LandingPreviewPayload["extraBusinessCards"]) || undefined,
    extraWifiConfigs: (est.extraWifiConfigs as LandingPreviewPayload["extraWifiConfigs"]) || undefined,
  };
}
import {
  Loader2,
  ArrowLeft,
  Download,
  Save,
  Palette,
  X,
  Layout,
  ChevronDown,
  QrCode,
  Pencil,
  ExternalLink,
  Crown,
  Copy,
  Check,
  Trash2,
  Package,
  Printer,
  Clapperboard,
} from "lucide-react";
import Link from "next/link";
import { qrPreviewDataUrl } from "@/lib/qr-preview";
import { scanUrlForCode } from "@/lib/utils";
import type { TemplateLayout } from "@/types/template";
import QRTemplateEditor from "@/components/dashboard/QRTemplateEditor";
import PrintSheetDesigner from "@/components/dashboard/PrintSheetDesigner";
import StickerOrderDialog from "@/components/dashboard/StickerOrderDialog";
import {
  QR_CODE_TEMPLATES,
  renderQRTemplate,
  canvasDisplaySize,
  normalizeQRTemplateConfig,
  qrStylePresetTemplateId,
  resolveQrStyleConfig,
  resolveQrStyleName,
  isBuiltInQrStyleTemplateId,
  type QRTemplateConfig,
} from "@/lib/qr-code-templates";
import { downloadQrCode, QR_EXPORT_SIZE } from "@/lib/qr-download";
import {
  BUILTIN_STICKER_TEMPLATES,
  stickerPresetTemplateId,
} from "@/lib/builtin-sticker-templates";
import { PLAN_PRICING, formatRub } from "@/lib/plans";
import { TEMPLATE_ROUTES } from "@/lib/template-routes";
import { REDIRECT_INTERSTITIAL_SECONDS } from "@/lib/redirect-interstitial";

interface QRCodeData {
  id: string;
  code: string;
  label: string | null;
  isActive: boolean;
  mode: QRMode;
  redirectUrl: string | null;
  customSectionId: string | null;
  formId?: string | null;
  scansCount: number;
  establishmentId: string | null;
  templateId: string | null;
  qrStyleTemplateId: string | null;
  landingGrandfathered?: boolean;
  redirectGrandfathered?: boolean;
  establishment: {
    name: string;
    id: string;
    pageModules?: unknown;
    menu?: MenuData | null;
  } | null;
  fileAsset: FileAssetData | null;
}

interface Establishment {
  id: string;
  name: string;
  yandexMapsUrl?: string | null;
}

interface Template {
  id: string;
  name: string;
  layout: TemplateLayout;
}

/** Placeholder code for QR preview before the code is created in the DB */
const CREATE_PREVIEW_CODE = "__preview__";

export default function QRCodeSettingsPage() {
  const { status } = useSession();
  const router = useRouter();
  const params = useParams();
  const lockedProjectId = useLockedProjectId();
  const qrId = ((params.qrId || params.id) as string) || "";
  const isCreateMode = qrId === "new";
  const lockedEstId =
    lockedProjectId && !isUnassignedProjectId(lockedProjectId) ? lockedProjectId : null;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [qrImageUrl, setQrImageUrl] = useState("");
  const [shortLinkCopied, setShortLinkCopied] = useState(false);

  const [qrData, setQrData] = useState<QRCodeData | null>(null);
  const [establishments, setEstablishments] = useState<Establishment[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);

  const [label, setLabel] = useState("");
  const [mode, setMode] = useState<QRMode>("REVIEW");
  const [redirectUrl, setRedirectUrl] = useState("");
  const [establishmentId, setEstablishmentId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [qrStyleTemplateId, setQrStyleTemplateId] = useState("");

  const [fileAssetData, setFileAssetData] = useState<FileAssetData | null>(null);
  const [routingGroup, setRoutingGroup] = useState<RoutingGroup>("SECTION");
  const [sectionTarget, setSectionTarget] = useState<SectionTarget>("REVIEW");
  const [customSectionId, setCustomSectionId] = useState<string | null>(null);
  const [pageModules, setPageModules] = useState<PageModules>(parsePageModules(null));
  const [previewMenu, setPreviewMenu] = useState<MenuData | null>(null);
  const [landingPreview, setLandingPreview] = useState<LandingPreviewPayload | null>(null);
  const [customPages, setCustomPages] = useState<
    { id: string; menuItemLabel: string; enabled: boolean; type?: string }[]
  >([]);
  const [legacyFileMode, setLegacyFileMode] = useState(false);
  const [projectForms, setProjectForms] = useState<{ id: string; title: string; enabled: boolean }[]>([]);

  const [isPro, setIsPro] = useState(false);
  const [qrDownloading, setQrDownloading] = useState(false);
  const [qrHint, setQrHint] = useState("");
  const [deletingQr, setDeletingQr] = useState(false);
  /** API вернул upgradeRequired (403 по тарифу) — показываем ссылку на тарифы. */
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  const [showQrStyleTemplatePicker, setShowQrStyleTemplatePicker] = useState(false);
  const [editingQrStyleTemplate, setEditingQrStyleTemplate] = useState<Template | null>(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [showLandingPaywall, setShowLandingPaywall] = useState(false);
  const [showPrintSheet, setShowPrintSheet] = useState(false);
  const [showStickers, setShowStickers] = useState(false);

  const generateQRImage = useCallback(
    async (code: string, styleTemplateId: string, styleTemplates: Template[]) => {
      const url = await qrPreviewDataUrl(scanUrlForCode(code), {
        qrStyleTemplateId: styleTemplateId || null,
        qrStyleTemplates: styleTemplates,
        isPro,
        size: 512,
      });
      setQrImageUrl(url);
    },
    [isPro],
  );

  const persistQrStyleTemplate = useCallback(
    async (nextId: string) => {
      setQrStyleTemplateId(nextId);
      if (isCreateMode) return;
      try {
        const res = await fetch("/api/qrcodes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: qrId, qrStyleTemplateId: nextId || null }),
        });
        if (res.ok) {
          const data = await res.json();
          setQrData((prev) => (prev ? { ...prev, qrStyleTemplateId: data.qrcode.qrStyleTemplateId } : prev));
        }
      } catch {
        /* ignore — user can save manually */
      }
    },
    [qrId, isCreateMode],
  );

  // Ссылка `#qr-mode` (после восстановления QR) — сразу к выбору режима, он ниже первого экрана.
  useEffect(() => {
    if (loading || window.location.hash !== "#qr-mode") return;
    document.getElementById("qr-mode")?.scrollIntoView({ block: "start" });
  }, [loading]);

  useEffect(() => {
    const welcome = new URLSearchParams(window.location.search).get("welcome") === "1";
    if (welcome) queueMicrotask(() => setShowWelcome(true));
  }, []);

  useEffect(() => {
    if (status === "unauthenticated") router.push("/login");
    if (status !== "authenticated") return;

    if (isCreateMode) {
      const estFromUrl =
        lockedEstId ||
        new URLSearchParams(window.location.search).get("est") ||
        "";

      Promise.all([
        fetch("/api/establishments").then((r) => r.json()),
        fetch("/api/templates").then((r) => r.json()),
        fetch("/api/qrcodes").then((r) => r.json()),
      ])
        .then(([estData, tplData, qrListData]) => {
          const tplList = (tplData.templates || []) as Template[];
          const estList = (estData.establishments || []) as Establishment[];
          const estMatch = estList.find((e) => e.id === estFromUrl);
          setEstablishments(estList);
          setTemplates(tplList);
          setIsPro(qrListData.isPro || false);
          const qrList = (qrListData.qrcodes || []) as {
            establishmentId: string | null;
            mode: string;
          }[];
          const sameEst = qrList.filter((q) => q.establishmentId === estFromUrl);
          const canUseLanding = qrListData.isPro || false;
          const creatingWithoutProject = lockedProjectId === UNASSIGNED_PROJECT_ID;
          const preferReview =
            !creatingWithoutProject &&
            (
              !canUseLanding ||
              sameEst.some((q) => q.mode === "REVIEW") ||
              !!estMatch?.yandexMapsUrl
            );
          setEstablishmentId(estFromUrl);
          if (creatingWithoutProject) {
            setRoutingGroup("REDIRECT");
            setMode("REDIRECT");
          } else if (preferReview) {
            setRoutingGroup("SECTION");
            setSectionTarget("REVIEW");
            setMode("REVIEW");
          } else {
            setRoutingGroup("LANDING");
            setMode("LANDING");
          }
          setQrData({
            id: "",
            code: CREATE_PREVIEW_CODE,
            label: null,
            isActive: false,
            mode: creatingWithoutProject ? "REDIRECT" : preferReview ? "REVIEW" : "LANDING",
            redirectUrl: null,
            customSectionId: null,
            scansCount: 0,
            establishmentId: estFromUrl || null,
            templateId: null,
            qrStyleTemplateId: null,
            landingGrandfathered: false,
            establishment: estMatch ? { id: estMatch.id, name: estMatch.name } : null,
            fileAsset: null,
          });
          const defaultSticker = stickerPresetTemplateId(BUILTIN_STICKER_TEMPLATES[0].id);
          setTemplateId(defaultSticker);
          generateQRImage(CREATE_PREVIEW_CODE, "", tplList);
          setLoading(false);
        })
        .catch(() => {
          setError("Не удалось загрузить данные. Обновите страницу.");
          setLoading(false);
        });
      return;
    }

    Promise.all([
      fetch(`/api/qrcodes?id=${qrId}`).then(async (r) => {
        if (!r.ok) {
          const body = await r.json().catch(() => ({}));
          const err = new Error(r.status === 404 ? "NOT_FOUND" : "LOAD_FAILED");
          (err as Error & { detail?: string }).detail =
            typeof body.error === "string" ? body.error : "";
          throw err;
        }
        return r.json();
      }),
      fetch("/api/establishments").then((r) => r.json()),
      fetch("/api/templates").then((r) => r.json()),
    ])
      .then(([qrResponse, estData, tplData]) => {
        const qr = qrResponse.qrcode;
        const pro = qrResponse.isPro || false;
        setQrData(qr);
        setLabel(qr.label || "");
        const qrMode = (qr.mode || "REVIEW") as QRMode;
        setMode(qrMode);
        const routing = modeToRouting(qrMode);
        setRoutingGroup(routing.group);
        setLegacyFileMode(!!routing.legacyFile);
        if (routing.section && isBuiltinSection(routing.section)) {
          setSectionTarget(routing.section);
        }
        setCustomSectionId(qr.customSectionId || null);
        if (qr.customSectionId) {
          setSectionTarget(customSectionIdToTarget(qr.customSectionId));
        }
        if (qrMode === "FORM" && qr.formId) {
          setSectionTarget(formIdToTarget(qr.formId));
        }
        setRedirectUrl(qr.redirectUrl || "");
        setEstablishmentId(qr.establishmentId || "");
        setTemplateId(qr.templateId || "");
        setQrStyleTemplateId(qr.qrStyleTemplateId || "");
        setIsPro(pro);
        setEstablishments(estData.establishments || []);
        const tplList = (tplData.templates || []) as Template[];
        setTemplates(tplList);
        if (!qr.templateId) {
          const defaultSticker = tplList.find(
            (t) => (t.layout as { __type?: string }).__type === "sticker"
          );
          if (defaultSticker) {
            setTemplateId(defaultSticker.id);
            fetch("/api/qrcodes", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: qrId, templateId: defaultSticker.id }),
            }).catch(() => {});
          }
        }
        if (qr.fileAsset) setFileAssetData(qr.fileAsset);
        const estId = qr.establishmentId || qr.establishment?.id;
        if (estId) {
          fetch(`/api/establishments/${estId}/page`)
            .then((r) => r.json())
            .then((res) => {
              if (res.establishment) {
                setPageModules(parsePageModules(res.establishment.pageModules));
                setPreviewMenu(res.establishment.menu ?? null);
                setCustomPages((res.establishment.customPages || []).map((p: { id: string; menuItemLabel: string; enabled: boolean; type?: string }) => ({
                  id: p.id,
                  menuItemLabel: p.menuItemLabel,
                  enabled: p.enabled,
                  type: p.type,
                })));
              }
            })
            .catch(() => {});
        } else if (qr.establishment?.menu) {
          setPreviewMenu(qr.establishment.menu);
          setPageModules(parsePageModules(qr.establishment.pageModules));
        }
        generateQRImage(qr.code, qr.qrStyleTemplateId || "", tplList);
        setLoading(false);
      })
      .catch((e: Error & { detail?: string }) => {
        if (e.message === "LOAD_FAILED" && e.detail?.includes("qrStyleTemplate")) {
          setError(
            "Не удалось загрузить QR: устарел Prisma Client. Выполните npx prisma generate и перезапустите npm run dev.",
          );
        } else if (e.message === "NOT_FOUND") {
          setError("QR-код не найден");
        } else {
          setError("Не удалось загрузить QR-код. Обновите страницу или попробуйте позже.");
        }
        setLoading(false);
      });
  }, [
    status,
    router,
    qrId,
    generateQRImage,
    isCreateMode,
    lockedEstId,
    lockedProjectId,
  ]);

  useEffect(() => {
    if (!qrData) return;
    const timer = setTimeout(() => {
      generateQRImage(qrData.code, qrStyleTemplateId, templates);
    }, 200);
    return () => clearTimeout(timer);
  }, [qrStyleTemplateId, isPro, qrData, templates, generateQRImage]);

  const qrStyleTemplates = templates.filter(
    (t) => (t.layout as { __type?: string }).__type === "qr-style"
  );

  const userQrStyleTemplates = qrStyleTemplates.filter((t) => !isBuiltInQrStyleTemplateId(t.id));

  const openEditQrStyleTemplate = useCallback((t: Template) => {
    const config = (t.layout as { config?: QRTemplateConfig }).config;
    if (!config) return;
    setShowQrStyleTemplatePicker(false);
    setEditingQrStyleTemplate(t);
  }, []);

  const handleQrStyleTemplateSaved = useCallback(
    (id: string, name: string, config: QRTemplateConfig) => {
      setTemplates((prev) => {
        const exists = prev.some((t) => t.id === id);
        const layout = { __type: "qr-style", config } as unknown as TemplateLayout;
        if (exists) {
          return prev.map((t) => (t.id === id ? { ...t, name, layout } : t));
        }
        return [...prev, { id, name, layout }];
      });
      setEditingQrStyleTemplate(null);
    },
    [],
  );

  const handleDeleteQr = async () => {
    if (!qrData || isCreateMode) return;
    const name = label.trim() || qrData.code;
    if (!window.confirm(`Удалить QR «${name}»? Напечатанный код перестанет открываться.`)) return;
    setDeletingQr(true);
    try {
      const res = await fetch(`/api/qrcodes?id=${encodeURIComponent(qrData.id)}`, { method: "DELETE" });
      if (!res.ok) {
        window.alert("Не удалось удалить QR-код");
        return;
      }
      router.push(projectQrcodesPath(lockedEstId || lockedProjectId || establishmentId || UNASSIGNED_PROJECT_ID));
    } finally {
      setDeletingQr(false);
    }
  };

  // ?print=1 (из списка QR и мастера) — сразу открыть табличку для печати.
  const printAutoOpened = useRef(false);
  useEffect(() => {
    if (printAutoOpened.current || isCreateMode || !qrData?.id) return;
    if (new URLSearchParams(window.location.search).get("print") !== "1") return;
    printAutoOpened.current = true;
    queueMicrotask(() => setShowPrintSheet(true));
    const url = new URL(window.location.href);
    url.searchParams.delete("print");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [isCreateMode, qrData?.id]);

  const handleDownloadQR = async (
    format: "png" | "svg",
    opts?: { transparentBackground?: boolean },
  ) => {
    if (!qrData) return;
    if (isCreateMode) {
      setQrHint("Сначала создайте QR-код");
      return;
    }
    setQrDownloading(true);
    setQrHint("");
    try {
      const payload = scanUrlForCode(qrData.code);
      await downloadQrCode(format, payload, `qr-${qrData.code}`, {
        qrStyleTemplateId,
        qrStyleTemplates,
        isPro,
        size: QR_EXPORT_SIZE,
        transparentBackground: opts?.transparentBackground,
      });
    } catch {
      setQrHint("Ошибка генерации QR-кода");
    } finally {
      setQrDownloading(false);
    }
  };

  useEffect(() => {
    if (!establishmentId) {
      queueMicrotask(() => setLandingPreview(null));
      return;
    }
    fetch(`/api/establishments/${establishmentId}/page`)
      .then((r) => r.json())
      .then((res) => {
        if (res.establishment) {
          const est = res.establishment as Record<string, unknown>;
          const landing = landingPreviewFromEstablishment(est);
          setLandingPreview(landing);
          setPageModules(landing.pageModules);
          setPreviewMenu(landing.menu ?? null);
          setCustomPages(
            (landing.customPages || []).map((p) => ({
              id: p.id,
              menuItemLabel: p.menuItemLabel,
              enabled: p.enabled,
              type: p.type,
            })),
          );
        }
      })
      .catch(() => {});
  }, [establishmentId]);

  // Формы проекта — для режима «Анкета» в быстром доступе.
  useEffect(() => {
    const estId = lockedEstId || establishmentId;
    if (!estId || isUnassignedProjectId(estId)) return;
    let cancelled = false;
    fetch(`/api/forms?establishmentId=${estId}`)
      .then((r) => (r.ok ? r.json() : { forms: [] }))
      .then((data: { forms?: { id: string; title: string; enabled: boolean }[] }) => {
        if (!cancelled) setProjectForms((data.forms ?? []).map((f) => ({ id: f.id, title: f.title, enabled: f.enabled })));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lockedEstId, establishmentId]);

  const applyRouting = (group: RoutingGroup, section?: SectionTarget, customPageId?: string | null) => {
    setRoutingGroup(group);
    setLegacyFileMode(false);
    if (customPageId) {
      setCustomSectionId(customPageId);
      setSectionTarget(customSectionIdToTarget(customPageId));
    } else if (section && isBuiltinSection(section)) {
      setCustomSectionId(null);
      setSectionTarget(section);
    } else {
      setCustomSectionId(null);
      if (section) setSectionTarget(section);
    }
    setMode(routingToMode(group, section, customPageId || undefined));
  };

  const selectedFormId = targetToFormId(sectionTarget);

  const handleSaveBasic = async () => {
    const saveMode = routingToMode(routingGroup, sectionTarget, customSectionId || undefined);
    if (saveMode === "FORM" && !selectedFormId) {
      setError("Выберите форму");
      return;
    }
    if (routingGroup === "REDIRECT" && !redirectUrl.trim()) {
      setError("Укажите URL для редиректа");
      return;
    }
    if ((routingGroup === "LANDING" || routingGroup === "SECTION") && !establishmentId) {
      setError("Привяжите QR-код к проекту");
      return;
    }
    setSaving(true);
    setError("");
    setUpgradeRequired(false);
    setSaved(false);

    try {
      if (isCreateMode) {
        const postRes = await fetch("/api/qrcodes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: label || undefined,
            mode: saveMode,
            redirectUrl: routingGroup === "REDIRECT" ? redirectUrl : undefined,
            establishmentId: establishmentId || undefined,
            formId: saveMode === "FORM" ? selectedFormId : undefined,
          }),
        });
        const postData = await postRes.json();
        if (!postRes.ok) {
          setError(postData.error || "Ошибка создания");
          setUpgradeRequired(Boolean(postData.upgradeRequired));
          return;
        }

        const newId = postData.qrcode?.id as string | undefined;
        if (!newId) {
          setError("Не удалось создать QR-код");
          return;
        }

        const putRes = await fetch("/api/qrcodes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: newId,
            templateId: templateId || null,
            qrStyleTemplateId: qrStyleTemplateId || null,
            customSectionId: saveMode === "CUSTOM_SECTION" ? (customSectionId || null) : null,
            tipsType: null,
            tipsPhone: null,
            tipsBankName: null,
          }),
        });
        if (!putRes.ok) {
          const putData = await putRes.json();
          setError(putData.error || "QR создан, но не все настройки сохранились");
          setUpgradeRequired(Boolean(putData.upgradeRequired));
          router.replace(projectQrPath(lockedEstId || establishmentId || UNASSIGNED_PROJECT_ID, newId));
          return;
        }

        router.replace(projectQrPath(lockedEstId || establishmentId || UNASSIGNED_PROJECT_ID, newId));
        return;
      }

      const payload: Record<string, unknown> = {
        id: qrId,
        label: label || null,
        mode: saveMode,
        redirectUrl: routingGroup === "REDIRECT" ? redirectUrl : null,
        customSectionId: saveMode === "CUSTOM_SECTION" ? (customSectionId || null) : null,
        ...(saveMode === "FORM" ? { formId: selectedFormId } : {}),
        establishmentId: establishmentId || null,
        templateId: templateId || null,
        qrStyleTemplateId: qrStyleTemplateId || null,
        tipsType: null,
        tipsPhone: null,
        tipsBankName: null,
      };

      payload.isActive = true;

      const res = await fetch("/api/qrcodes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Ошибка сохранения");
        setUpgradeRequired(Boolean(data.upgradeRequired));
        return;
      }

      const data = await res.json();
      setQrData(data.qrcode);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);

      generateQRImage(qrData!.code, qrStyleTemplateId, templates);
    } catch {
      setError("Ошибка соединения");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFileAsset = async (assetData: FileAssetData) => {
    setSaving(true);
    setError("");

    try {
      if (!assetData.id) {
        setError("Сначала загрузите файл");
        return;
      }

      if (assetData.title !== fileAssetData?.title) {
        const res = await fetch("/api/file-assets", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: assetData.id, title: assetData.title }),
        });
        if (!res.ok) {
          const d = await res.json();
          setError(d.error || "Ошибка обновления названия");
          return;
        }
        const d = await res.json();
        setFileAssetData(d.fileAsset);
      }

      await fetch("/api/qrcodes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: qrId,
          mode: "FILE",
          fileAssetId: assetData.id,
        }),
      });
      setMode("FILE");
      setRoutingGroup("SECTION");
      setLegacyFileMode(true);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError("Ошибка соединения");
    } finally {
      setSaving(false);
    }
  };

  const handleFileDeleted = async () => {
    setFileAssetData(null);
    await fetch("/api/qrcodes", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: qrId, fileAssetId: null }),
    });
  };

  if (loading) {
    return (
      <div className="flex min-h-screen bg-gray-50">
          <main className="flex min-w-0 flex-1 items-center justify-center p-4">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
        </main>
      </div>
    );
  }

  if (!isCreateMode && !qrData) {
    return (
      <div className="flex min-h-screen bg-gray-50">
          <main className="flex min-w-0 flex-1 items-center justify-center p-4">
          <div className="text-center space-y-4">
            <p className="text-lg text-gray-500">{error || "QR-код не найден"}</p>
            <Button onClick={() => router.push(projectQrcodesPath(lockedEstId || lockedProjectId || UNASSIGNED_PROJECT_ID))}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Назад к списку
            </Button>
          </div>
        </main>
      </div>
    );
  }

  if (!qrData) {
    return null;
  }

  const previewName =
    qrData.establishment?.name ||
    establishments.find((e) => e.id === establishmentId)?.name ||
    "Проект";
  const canSelectLanding =
    isPro || !!qrData.landingGrandfathered || (!isCreateMode && mode === "LANDING");
  const backProjectId =
    lockedEstId || lockedProjectId || establishmentId || UNASSIGNED_PROJECT_ID;
  const micrositeHref =
    lockedEstId || establishmentId
      ? projectPagePath(lockedEstId || establishmentId)
      : "/dashboard/projects";
  const guestHref = `/q/${encodeURIComponent(qrData.code)}`;
  /** На мобиле в режиме создания «Режим работы» идёт раньше «Основных настроек». */
  const reorderForCreate = isCreateMode;
  const selectClass =
    "w-full px-3 py-2 border border-gray-300 rounded-lg text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500";
  const smallActionClass =
    "inline-flex min-h-10 items-center gap-0.5 text-xs font-medium sm:min-h-0";

  return (
    <div className="flex min-h-screen bg-gray-50">
      <LandingProPaywall
        open={showLandingPaywall}
        onClose={() => setShowLandingPaywall(false)}
      />
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto w-full max-w-6xl space-y-6">
          <div className="flex items-start gap-2 sm:items-center sm:gap-3">
            <Link
              href={projectQrcodesPath(backProjectId)}
              aria-label="К списку QR-кодов"
              className="-ml-2 shrink-0 rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-bold text-gray-900">
                {isCreateMode ? "Новый QR-код" : "Настройка QR-кода"}
              </h1>
              <p className="text-gray-500 mt-1 text-sm">
                {isCreateMode
                  ? "Выберите, куда попадёт гость, затем создайте код"
                  : <span className="font-mono break-all">{qrData.code}</span>}
              </p>
            </div>
            {!isCreateMode && (
              <a
                href={guestHref}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden shrink-0 items-center gap-1.5 rounded-lg border-2 border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 sm:inline-flex"
              >
                <ExternalLink className="h-4 w-4" />
                Открыть как гость
              </a>
            )}
          </div>

          {showWelcome && !isCreateMode && (
            <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
              <strong>QR готов к работе.</strong> Скачайте QR-код (PNG или SVG) в блоке «Шаблон
              QR-кода» и проверьте, что увидит гость:{" "}
              <a
                href={guestHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium underline underline-offset-2 hover:text-green-700"
              >
                открыть как гость
              </a>
              .
            </div>
          )}

          <div className="flex flex-col gap-6">
          <div
            className={
              reorderForCreate
                ? "contents lg:grid lg:grid-cols-3 lg:gap-6"
                : "grid grid-cols-1 lg:grid-cols-3 gap-6"
            }
          >
            <div className={`lg:col-span-1 space-y-4 ${reorderForCreate ? "order-1 lg:order-none" : ""}`}>
              <Card padding="sm">
                <div className="relative flex items-center justify-center min-h-[180px] sm:min-h-[220px]">
                  {qrImageUrl && (
                    <img
                      src={qrImageUrl}
                      alt={isCreateMode ? "Черновик QR-кода" : `QR ${qrData.code}`}
                      className={`max-w-full max-h-56 sm:max-h-64 w-auto h-auto rounded-lg object-contain ${
                        isCreateMode ? "opacity-40" : ""
                      }`}
                    />
                  )}
                  {isCreateMode && (
                    <span className="absolute inset-x-0 top-1/2 mx-auto w-fit -translate-y-1/2 rounded-full bg-gray-900/80 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
                      Черновик
                    </span>
                  )}
                </div>
                {isCreateMode && (
                  <p className="mt-2 text-center text-xs text-gray-500">
                    Настоящий код и ссылка появятся после создания
                  </p>
                )}
                {!isCreateMode && (
                  <div className="mt-3 border-t border-gray-100 pt-3">
                    <p className="mb-1 text-xs font-medium text-gray-500">Короткая ссылка</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 truncate rounded-lg bg-gray-50 px-3 py-2 font-mono text-xs text-gray-700">
                        {scanUrlForCode(qrData.code)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-10 sm:h-auto"
                        onClick={() => {
                          const url = scanUrlForCode(qrData.code);
                          const copyPromise = navigator.clipboard
                            ? navigator.clipboard.writeText(url)
                            : Promise.reject();
                          copyPromise
                            .then(() => {
                              setShortLinkCopied(true);
                              setTimeout(() => setShortLinkCopied(false), 2000);
                            })
                            .catch(() => {
                              window.prompt("Скопируйте ссылку", url);
                            });
                        }}
                      >
                        {shortLinkCopied ? (
                          <Check className="mr-1 h-4 w-4" />
                        ) : (
                          <Copy className="mr-1 h-4 w-4" />
                        )}
                        {shortLinkCopied ? "Скопировано" : "Копировать"}
                      </Button>
                    </div>
                    <a
                      href={guestHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-800 sm:min-h-0"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Открыть как гость
                    </a>
                  </div>
                )}
              </Card>

              <Card>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Статус</span>
                    <Badge variant={isCreateMode ? "default" : qrData.isActive ? "success" : "warning"}>
                      {isCreateMode ? "Черновик" : qrData.isActive ? "Активен" : "Неактивен"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Режим</span>
                    <Badge variant="default">
                      {MODE_LABELS[mode]}
                    </Badge>
                  </div>
                  {!isCreateMode && (
                    <div className="flex items-center justify-between">
                      <span className="text-gray-500">Сканирований</span>
                      <span className="font-medium">{qrData.scansCount}</span>
                    </div>
                  )}
                  {qrData.establishment && (
                    <div className="flex items-center justify-between">
                      <span className="text-gray-500">Проект</span>
                      <span className="font-medium text-right truncate max-w-[140px]">
                        {qrData.establishment.name}
                      </span>
                    </div>
                  )}
                  {!isCreateMode && (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      className="w-full"
                      onClick={() => void handleDeleteQr()}
                      disabled={deletingQr}
                    >
                      <Trash2 className="mr-1.5 h-4 w-4" />
                      {deletingQr ? "Удаляем..." : "Удалить QR"}
                    </Button>
                  )}
                </div>
              </Card>
            </div>

            <div className={`lg:col-span-2 space-y-4 ${reorderForCreate ? "order-3 lg:order-none" : ""}`}>
              <Card>
                <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <Palette className="w-4 h-4" />
                  Основные настройки
                </h3>
                <div className="space-y-4">
                  <Input
                    label="Название / метка"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Например: Сайт, Баннер, Telegram, Стол 1"
                  />

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Проект
                    </label>
                    {lockedEstId ? (
                      <p className="px-3 py-2 rounded-lg bg-gray-50 text-sm text-gray-800">
                        {establishments.find((e) => e.id === lockedEstId)?.name || "Текущий проект"}
                      </p>
                    ) : (
                    <select
                      value={establishmentId}
                      onChange={(e) => setEstablishmentId(e.target.value)}
                      className={selectClass}
                    >
                      <option value="">Без проекта · Активен</option>
                      {establishments.map((est) => (
                        <option key={est.id} value={est.id}>
                          {est.name}
                        </option>
                      ))}
                    </select>
                    )}
                  </div>

                  <div className="border-t border-gray-100 pt-4 space-y-5">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1">
                        <QrCode className="w-3.5 h-3.5" />
                        Шаблон QR-кода
                      </label>
                      {(() => {
                        const selectedName = resolveQrStyleName(qrStyleTemplateId, qrStyleTemplates);
                        const config = resolveQrStyleConfig(qrStyleTemplateId, qrStyleTemplates);
                        const selectedUserTpl = userQrStyleTemplates.find((t) => t.id === qrStyleTemplateId);
                        return (
                          <div className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 bg-gray-50 mb-2">
                            {config ? (
                              <QRStyleMiniPreview config={config} payload={scanUrlForCode(qrData.code)} />
                            ) : (
                              <div className="w-14 h-14 rounded-lg bg-gray-200 flex items-center justify-center text-gray-400 text-xs shrink-0">
                                —
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-gray-900 truncate">
                                {selectedName ?? "Стандартный QR"}
                              </p>
                              <p className="text-xs text-gray-400 mt-0.5">
                                {selectedName
                                  ? "Стиль, логотип и рамка — в редакторе шаблона"
                                  : "Без шаблона — стандартный QR с водяным знаком"}
                              </p>
                              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setShowQrStyleTemplatePicker(true)}
                                  className={`${smallActionClass} text-indigo-600 hover:text-indigo-800`}
                                >
                                  {selectedName ? "Сменить" : "Выбрать"} <ChevronDown className="w-3 h-3" />
                                </button>
                                {selectedUserTpl && (
                                  <>
                                    <span className="text-gray-300">·</span>
                                    <button
                                      type="button"
                                      onClick={() => openEditQrStyleTemplate(selectedUserTpl)}
                                      className={`${smallActionClass} text-gray-500 hover:text-indigo-600`}
                                    >
                                      Редактировать
                                    </button>
                                  </>
                                )}
                                {selectedName && (
                                  <>
                                    <span className="text-gray-300">·</span>
                                    <button
                                      type="button"
                                      onClick={() => void persistQrStyleTemplate("")}
                                      className={`${smallActionClass} text-gray-400 hover:text-red-500`}
                                    >
                                      Убрать
                                    </button>
                                  </>
                                )}
                                <span className="text-gray-300">·</span>
                                <Link
                                  href={TEMPLATE_ROUTES.qr}
                                  className={`${smallActionClass} text-gray-500 hover:text-indigo-600`}
                                >
                                  Шаблоны QR-кодов →
                                </Link>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                      {isCreateMode ? (
                        <p className="text-xs text-gray-500">
                          Скачать PNG и SVG можно после создания QR-кода.
                        </p>
                      ) : (
                      <>
                      <button
                        type="button"
                        onClick={() => setShowPrintSheet(true)}
                        className="mb-2 flex w-full items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-left transition hover:border-indigo-400 hover:bg-indigo-100"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                          <Printer className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-indigo-900">Табличка для печати</span>
                          <span className="block text-xs text-indigo-700/80">
                            A6–A3, домик на стол, стикеры · готовый PDF
                          </span>
                        </span>
                      </button>
                      <Link
                        href={`/dashboard/3d-qr?code=${encodeURIComponent(qrData.code)}`}
                        className="mb-2 flex w-full items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                          <Clapperboard className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-gray-900">3D-ролик для видео</span>
                          <span className="block text-xs text-gray-500">MP4 для YouTube, VK, RUTUBE и сторис · PRO</span>
                        </span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => setShowStickers(true)}
                        className="mb-2 flex w-full items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                          <Package className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-gray-900">Заказать готовые наклейки</span>
                          <span className="block text-xs text-gray-500">
                            Напечатаем и привезём в пункт выдачи
                          </span>
                        </span>
                      </button>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-10 sm:h-9"
                          onClick={() => void handleDownloadQR("png")}
                          disabled={qrDownloading}
                        >
                          <Download className="w-4 h-4 mr-1" />
                          {qrDownloading ? "Готовим..." : "PNG"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-10 sm:h-9"
                          onClick={() =>
                            void handleDownloadQR("png", { transparentBackground: true })
                          }
                          disabled={qrDownloading}
                          title="Прозрачный фон — удобно накладывать на макеты"
                        >
                          <Download className="w-4 h-4 mr-1" />
                          PNG без фона
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-10 sm:h-9"
                          onClick={() => void handleDownloadQR("svg")}
                          disabled={qrDownloading}
                        >
                          <Download className="w-4 h-4 mr-1" />
                          SVG
                        </Button>
                      </div>
                      </>
                      )}
                      {qrHint && (
                        <p className="mt-1 text-xs text-amber-700">{qrHint}</p>
                      )}
                    </div>

                  </div>
                </div>
              </Card>

            </div>
          </div>

          <div
            className={`grid grid-cols-1 xl:grid-cols-3 gap-6 ${
              reorderForCreate ? "order-2 lg:order-none" : ""
            }`}
          >
            <div id="qr-mode" className="xl:col-span-2 space-y-4 scroll-mt-20">
              <Card>
                <h3 className="font-semibold text-gray-900 mb-2">Режим работы</h3>
                <p className="text-sm text-gray-500 mb-4">
                  Куда попадёт гость при сканировании этой наклейки
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {ROUTING_GROUPS.map((g) => {
                    const selected = routingGroup === g.id;
                    const landingLocked = g.id === "LANDING" && !canSelectLanding;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          if (landingLocked) {
                            setShowLandingPaywall(true);
                            return;
                          }
                          applyRouting(g.id, sectionTarget);
                        }}
                        className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                          selected
                            ? "border-indigo-600 bg-indigo-50"
                            : landingLocked
                              ? "border-gray-200 bg-gray-50 hover:border-indigo-300 hover:bg-white"
                              : "border-gray-200 bg-white hover:border-gray-300"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 text-lg ${
                              selected ? "bg-indigo-600" : "bg-gray-100"
                            }`}
                          >
                            {g.emoji}
                          </div>
                          <div>
                            <p className={`font-semibold ${selected ? "text-indigo-900" : "text-gray-900"}`}>
                              {g.label}
                              {g.id === "LANDING" && (
                                <span className="ml-2 inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                                  <Crown className="w-3 h-3" />
                                  PRO
                                </span>
                              )}
                            </p>
                            <p className={`text-sm mt-0.5 ${selected ? "text-indigo-700" : "text-gray-500"}`}>
                              {landingLocked
                                ? "Страница со всеми разделами в одном QR — на тарифах PRO и «Сеть»."
                                : g.desc}
                            </p>
                            {landingLocked && (
                              <span className="inline-block mt-2 text-xs font-medium text-indigo-600">
                                Что это даёт →
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {routingGroup === "LANDING" && (
                  <div className="mt-4 p-4 rounded-xl bg-indigo-50 border border-indigo-100">
                    {qrData.landingGrandfathered && !isPro && (
                      <p className="text-sm text-amber-900 mb-3">
                        Этот микросайт сохранён с бесплатного тарифа — гости по-прежнему его увидят.
                        Новые микросайты доступны на PRO.
                      </p>
                    )}
                    <p className="text-sm text-indigo-900 mb-3">
                      Контент страницы настраивается один раз для всего проекта
                    </p>
                    <Link
                      href={micrositeHref}
                      className="inline-flex h-10 items-center justify-center rounded-lg bg-gray-100 px-3 text-sm font-medium text-gray-900 transition-colors hover:bg-gray-200 sm:h-9"
                    >
                      <Layout className="w-4 h-4 mr-2" />
                      Редактировать микросайт
                    </Link>
                  </div>
                )}

                {routingGroup === "SECTION" && (
                  <div className="mt-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Открыть раздел
                    </label>
                    <select
                      value={
                        customSectionId
                          ? customSectionIdToTarget(customSectionId)
                          : isBuiltinSection(sectionTarget) || selectedFormId
                            ? sectionTarget
                            : "REVIEW"
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        const cId = targetToCustomPageId(val);
                        if (cId) {
                          applyRouting("SECTION", undefined, cId);
                        } else {
                          applyRouting("SECTION", val as SectionTarget, null);
                        }
                      }}
                      className={selectClass}
                    >
                      <optgroup label="Основные разделы">
                        {BUILTIN_SECTION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                      </optgroup>
                      {projectForms.length > 0 && (
                        <optgroup label="Формы и анкеты">
                          {projectForms.map((f) => (
                            <option key={f.id} value={formIdToTarget(f.id)}>
                              {f.title}
                              {f.enabled ? "" : " · выключена"}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {customPages.length > 0 && (
                        <optgroup label="Кастомные страницы">
                          {customPages.map((cp) => (
                            <option key={cp.id} value={customSectionIdToTarget(cp.id)}>
                              {cp.menuItemLabel}
                              {cp.type === "FILE" ? " · файл" : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    {(lockedEstId || establishmentId) && (
                      <p className="text-xs text-gray-500 mt-1">
                        {selectedFormId ? (
                          <>
                            Вопросы и текст после отправки —{" "}
                            <Link
                              href={projectFormsPath(lockedEstId || establishmentId, selectedFormId)}
                              className="font-medium text-indigo-600 hover:underline"
                            >
                              в редакторе формы
                            </Link>
                            {projectForms.find((f) => f.id === selectedFormId)?.enabled === false &&
                              " · форма выключена, гости увидят «не принимает заявки»"}
                          </>
                        ) : (
                          <>
                            Нужен опрос, запись или регистрация?{" "}
                            <Link
                              href={projectFormsPath(lockedEstId || establishmentId)}
                              className="font-medium text-indigo-600 hover:underline"
                            >
                              Создайте анкету из шаблона
                            </Link>
                            {projectForms.length > 0 && " — она появится в этом списке"}
                          </>
                        )}
                      </p>
                    )}
                    {(() => {
                      const hiddenBuiltin =
                        !customSectionId &&
                        isBuiltinSection(sectionTarget) &&
                        (() => {
                          const mk =
                            sectionTarget === "BUSINESS_CARD"
                              ? "businessCard"
                              : sectionTarget === "TIPS"
                                ? "tips"
                                : sectionTarget.toLowerCase();
                          return !pageModules[mk as keyof PageModules];
                        })();
                      const hiddenCustom =
                        customSectionId &&
                        !customPages.find((p) => p.id === customSectionId)?.enabled;
                      if (!hiddenBuiltin && !hiddenCustom) return null;
                      return (
                        <p className="text-xs text-indigo-600 mt-1">
                          Раздел скрыт в микросайте, но откроется по этому QR-коду.
                        </p>
                      );
                    })()}
                    {sectionTarget === "REVIEW" && !customSectionId && landingPreview && (lockedEstId || establishmentId) && (() => {
                      const urls = {
                        yandexMapsUrl: landingPreview.yandexMapsUrl ?? null,
                        twoGisUrl: landingPreview.twoGisUrl ?? null,
                        avitoUrl: landingPreview.avitoUrl ?? null,
                      };
                      const routing = isPro && landingPreview.reviewRouting
                        ? landingPreview.reviewRouting
                        : defaultReviewRoutingFor(urls);
                      const missing = starsMissingPlatformLinks(routing, urls);
                      if (missing.length === 0) return null;
                      return (
                        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                          Нет ссылки на площадку отзывов: гость с оценкой {missing.join(", ")}★ не сможет оставить
                          отзыв на картах.{" "}
                          <Link
                            href={projectSettingsPath(lockedEstId || establishmentId)}
                            className="font-semibold text-amber-900 underline"
                          >
                            Добавить ссылку на Яндекс или 2ГИС
                          </Link>
                        </div>
                      );
                    })()}
                    <p className="text-xs text-gray-400 mt-2">
                      {sectionTarget === "BUSINESS_CARD" && (lockedEstId || establishmentId) ? (
                        <>
                          Данные визитки — в разделе{" "}
                          <Link
                            href={projectCardPath(lockedEstId || establishmentId)}
                            className="text-indigo-600 hover:underline"
                          >
                            «Визитка»
                          </Link>
                        </>
                      ) : (
                        <>
                          Контент раздела — в{" "}
                          <Link href={micrositeHref} className="text-indigo-600 hover:underline">
                            Микросайте
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                )}

                {routingGroup === "REDIRECT" && (
                  <div className="mt-4">
                    <Input
                      label="URL для редиректа"
                      value={redirectUrl}
                      onChange={(e) => setRedirectUrl(e.target.value)}
                      placeholder="https://example.com"
                    />
                    {!isPro && !qrData?.redirectGrandfathered && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                            Сейчас · FREE
                          </p>
                          <p className="mt-1 text-sm text-amber-900 leading-relaxed">
                            Гость <b>{REDIRECT_INTERSTITIAL_SECONDS} сек. ждёт на экране QrStars</b>, и только потом переходит по ссылке.
                          </p>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                            В PRO
                          </p>
                          <p className="mt-1 text-sm text-emerald-900 leading-relaxed">
                            <b>Мгновенный переход</b> — без экрана и ожидания.
                          </p>
                        </div>
                        <Link
                          href="/dashboard/subscription"
                          className="sm:col-span-2 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-3 text-base font-semibold text-white hover:bg-indigo-700"
                        >
                          Купить PRO за {formatRub(PLAN_PRICING.PRO.yearlyRub)} в год →
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {legacyFileMode && (
                  <div className="mt-4 space-y-3">
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-100 text-sm text-amber-900">
                      Режим «Скачать файл» устарел. Создайте страницу типа «Скачать файл» в{" "}
                      <Link href={micrositeHref} className="font-medium underline">
                        Микросайте
                      </Link>{" "}
                      и выберите её в «Быстрый доступ».
                    </div>
                    <FileAssetEditor
                      initialData={fileAssetData}
                      onSave={handleSaveFileAsset}
                      onDelete={handleFileDeleted}
                      saving={saving}
                    />
                  </div>
                )}

                {error && (
                  <div
                    className={`mt-4 bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm ${
                      reorderForCreate ? "hidden lg:block" : ""
                    }`}
                  >
                    {error}
                    {upgradeRequired && (
                      <Link
                        href="/dashboard/subscription"
                        className="block mt-2 font-medium text-indigo-700 hover:text-indigo-900"
                      >
                        Перейти к тарифам →
                      </Link>
                    )}
                  </div>
                )}

                {!legacyFileMode && (
                  <div
                    className={`mt-6 flex-wrap items-center gap-3 ${
                      reorderForCreate ? "hidden lg:flex" : "flex"
                    }`}
                  >
                    <Button onClick={handleSaveBasic} disabled={saving} className="h-10 w-full sm:w-auto">
                      {saving ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          {isCreateMode ? "Создаём..." : "Сохранение..."}
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4 mr-2" />
                          {isCreateMode ? "Создать QR-код" : "Сохранить маршрут"}
                        </>
                      )}
                    </Button>
                    {saved && !isCreateMode && (
                      <span className="text-sm text-green-600 font-medium">Сохранено!</span>
                    )}
                  </div>
                )}
              </Card>
            </div>

            <div className="xl:col-span-1">
              <Card className="xl:sticky xl:top-8">
                <RoutingPreview
                  routingGroup={routingGroup}
                  section={routingGroup === "SECTION" ? sectionTarget : undefined}
                  establishmentName={previewName}
                  establishmentId={establishmentId || undefined}
                  landing={landingPreview}
                  pageModules={pageModules}
                  menu={previewMenu}
                  redirectUrl={redirectUrl}
                  showRedirectInterstitial={!isPro && !qrData?.redirectGrandfathered}
                  hasFile={!!fileAssetData?.id}
                  customPageLabel={customSectionId ? customPages.find((p) => p.id === customSectionId)?.menuItemLabel ?? null : null}
                />
              </Card>
            </div>
          </div>

          {reorderForCreate && !legacyFileMode && (
            /* На мобиле «Основные настройки» идут после режима — кнопка создания в самом конце. */
            <div className="order-4 space-y-3 lg:hidden">
              {error && (
                <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm">
                  {error}
                  {upgradeRequired && (
                    <Link
                      href="/dashboard/subscription"
                      className="block mt-2 font-medium text-indigo-700 hover:text-indigo-900"
                    >
                      Перейти к тарифам →
                    </Link>
                  )}
                </div>
              )}
              <Button onClick={handleSaveBasic} disabled={saving} className="h-11 w-full">
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Создаём...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2" />
                    Создать QR-код
                  </>
                )}
              </Button>
            </div>
          )}
          </div>
        </div>
      </main>

      {/* ── QR style template picker ── */}
      {showQrStyleTemplatePicker && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowQrStyleTemplatePicker(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="qr-style-picker-title"
            className="flex h-[92dvh] w-full max-w-3xl flex-col rounded-t-2xl bg-white shadow-2xl sm:h-auto sm:max-h-[85vh] sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 sm:p-5">
              <h3 id="qr-style-picker-title" className="font-bold text-gray-900 text-lg">Шаблон QR-кода</h3>
              <button
                type="button"
                aria-label="Закрыть"
                onClick={() => setShowQrStyleTemplatePicker(false)}
                className="-mr-2 rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-5 sm:p-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <button
                  onClick={() => { void persistQrStyleTemplate(""); setShowQrStyleTemplatePicker(false); }}
                  className={`flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all ${
                    !qrStyleTemplateId ? "border-indigo-500 bg-indigo-50" : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div className="w-20 h-20 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 text-xs">—</div>
                  <span className="text-xs text-gray-600 font-medium">Стандартный</span>
                </button>
              </div>

              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Готовые стили</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {QR_CODE_TEMPLATES.map((preset) => {
                    const id = qrStylePresetTemplateId(preset.id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => { void persistQrStyleTemplate(id); setShowQrStyleTemplatePicker(false); }}
                        className={`flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all ${
                          qrStyleTemplateId === id ? "border-indigo-500 bg-indigo-50" : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <div className="rounded-lg overflow-hidden shadow-sm">
                          <QRStyleMiniPreview config={preset.config} payload={scanUrlForCode(qrData?.code || "demo")} size={80} />
                        </div>
                        <span className="text-xs text-gray-700 font-medium text-center leading-tight">{preset.name}</span>
                        <span className="text-[10px] text-gray-400 text-center leading-tight line-clamp-2">{preset.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {userQrStyleTemplates.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Мои шаблоны</p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {userQrStyleTemplates.map((t) => {
                      const config = (t.layout as { config?: QRTemplateConfig }).config;
                      if (!config) return null;
                      return (
                        <div
                          key={t.id}
                          className={`flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all ${
                            qrStyleTemplateId === t.id ? "border-indigo-500 bg-indigo-50" : "border-gray-200 hover:border-gray-300"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => { void persistQrStyleTemplate(t.id); setShowQrStyleTemplatePicker(false); }}
                            className="flex flex-col items-center gap-2 w-full"
                          >
                            <div className="rounded-lg overflow-hidden shadow-sm">
                              <QRStyleMiniPreview config={config} payload={scanUrlForCode(qrData?.code || "demo")} size={80} />
                            </div>
                            <span className="text-xs text-gray-700 font-medium text-center leading-tight line-clamp-2">{t.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditQrStyleTemplate(t)}
                            className="flex min-h-10 items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 sm:min-h-0"
                          >
                            <Pencil className="w-3 h-3" />
                            Редактировать
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-gray-100 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Link
                href={TEMPLATE_ROUTES.qr}
                onClick={() => setShowQrStyleTemplatePicker(false)}
                className="inline-flex min-h-10 items-center text-sm text-indigo-600 hover:underline"
              >
                + Создать шаблон QR-кода
              </Link>
              <button type="button" onClick={() => setShowQrStyleTemplatePicker(false)} className="h-10 shrink-0 px-4 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200">
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrintSheet && qrData && !isCreateMode && (
        <PrintSheetDesigner
          qrId={qrData.id}
          code={qrData.code}
          mode={mode}
          projectName={previewName}
          logoUrl={landingPreview?.logoUrl ?? null}
          brandColor={landingPreview?.brandColor ?? null}
          wifi={
            landingPreview?.wifiConfig?.ssid
              ? { ssid: landingPreview.wifiConfig.ssid, password: landingPreview.wifiConfig.password || null }
              : null
          }
          qrStyleTemplateId={qrStyleTemplateId || null}
          qrStyleTemplates={qrStyleTemplates}
          isPro={isPro}
          onClose={() => setShowPrintSheet(false)}
        />
      )}

      {showStickers && qrData && !isCreateMode && (
        <StickerOrderDialog place="qr_card" mode={mode} onClose={() => setShowStickers(false)} />
      )}

      {editingQrStyleTemplate && (() => {
        const config = (editingQrStyleTemplate.layout as { config?: QRTemplateConfig }).config;
        if (!config) return null;
        return (
          <QRTemplateEditor
            preset={{
              id: editingQrStyleTemplate.id,
              name: editingQrStyleTemplate.name,
              description: "",
              accent: config.fg,
              config,
            }}
            existingId={editingQrStyleTemplate.id}
            existingName={editingQrStyleTemplate.name}
            bindQrId={qrData?.id}
            onClose={() => setEditingQrStyleTemplate(null)}
            onSaved={handleQrStyleTemplateSaved}
            onBound={(qrId, templateId) => {
              if (qrId === qrData?.id) {
                setQrStyleTemplateId(templateId);
                setQrData((prev) => (prev ? { ...prev, qrStyleTemplateId: templateId } : prev));
              }
            }}
          />
        );
      })()}

    </div>
  );
}

/* ── Mini canvas preview (shared helper) ── */
function QRStyleMiniPreview({
  config,
  payload,
  size = 56,
}: {
  config: QRTemplateConfig;
  payload: string;
  size?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [displaySize, setDisplaySize] = useState({ width: size, height: size });

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    renderQRTemplate(c, normalizeQRTemplateConfig(config), payload, size * 2)
      .then(() => setDisplaySize(canvasDisplaySize(c.width, c.height, size)))
      .catch(() => {});
  }, [config, payload, size]);

  return (
    <canvas
      ref={ref}
      style={{ display: "block", width: displaySize.width, height: displaySize.height }}
    />
  );
}

