"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { OWNER_METRIKA_SECTION_EVENT } from "@/lib/owner-metrika";
import NextImage from "next/image";
import {
  Coffee,
  Star,
  CreditCard,
  Wifi,
  FileText,
  ChevronRight,
  ArrowLeft,
  ExternalLink,
  ClipboardList,
  Banknote,
  Download,
  MapPin,
  Phone,
  Pencil,
} from "lucide-react";
import FileDownloadView from "@/components/scan/FileDownloadView";
import type { PageModules, ModuleKey, BuiltinModuleKey, ModuleLabels, ModuleIcons, ModuleTypes } from "@/lib/page-modules";
import {
  isBuiltinModuleKey,
  customModuleKeyToId,
  getModuleLabel,
  isTypedModuleKey,
  getModuleType,
  typedModuleKeyToInstanceId,
  resolveEnabledModuleOrder,
} from "@/lib/page-modules";
import MenuView from "@/components/scan/MenuView";
import LazyMenuView, { prefetchPublicMenu } from "@/components/scan/LazyMenuView";
import type { MenuData } from "@/components/dashboard/MenuEditor";
import { menuNeedsDeferredLoad } from "@/lib/menu-deferred";
import BusinessCardView from "@/components/scan/BusinessCardView";
import WifiConnect from "@/components/scan/WifiConnect";
import ScanFlow from "@/components/scan/ScanFlow";
import CustomPageView from "@/components/scan/CustomPageView";
import BlocksPageView from "@/components/scan/BlocksPageView";
import { pageBlocksHaveContent } from "@/lib/page-blocks";
import FormView, { type FormViewData } from "@/components/scan/FormView";
import TipsView from "@/components/scan/TipsView";
import TipsEmployeesView from "@/components/scan/TipsEmployeesView";
import type { PdConsent } from "@/components/scan/ScanFlow";
import type { ReviewRoutingConfig } from "@/lib/review-routing";
import { resolveLandingSubtitle } from "@/lib/brand-theme";
import type { BrandTheme } from "@/lib/brand-theme";
import {
  accentTextStyle,
  coverOverlayStyle,
  headerBarStyle,
  headingColor,
  iconBoxStyle,
  moduleButtonStyle,
  mutedColor,
  scanRootStyle,
  submutedColor,
} from "@/lib/brand-theme-ui";
import { useBrandThemeScan, type BrandThemeScanProps } from "@/components/scan/brand-theme-props";
import OpenStatusIndicator from "@/components/scan/OpenStatusIndicator";
import { parseWorkingHours } from "@/lib/working-hours";
import { menuHasLandingContent } from "@/lib/menu-content";
import DesktopSite, { type SiteAction, type SiteModuleLink } from "@/components/scan/site/DesktopSite";
import SiteTemplateSwitcher from "@/components/scan/site/SiteTemplateSwitcher";
import { useInitialSearch, useWideScreen } from "@/components/scan/site/use-wide-screen";
import { isSiteTemplateId, resolveSiteTemplate, type SiteTemplateId } from "@/lib/site-templates";
import { cardMessengerButtons } from "@/lib/business-card";

export interface CustomPageFileAsset {
  id: string;
  title: string | null;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  fileSize: number;
}

export interface CustomPageItem {
  id: string;
  menuItemLabel: string;
  title: string;
  content: string;
  type: string;
  url?: string | null;
  icon?: string | null;
  enabled: boolean;
  fileAsset?: CustomPageFileAsset | null;
}

interface MicroLandingViewProps {
  establishmentName: string;
  industry?: string | null;
  establishmentId: string;
  qrCodeId: string;
  pageModules: PageModules;
  moduleOrder: ModuleKey[] | null;
  moduleLabels?: ModuleLabels;
  moduleIcons?: ModuleIcons;
  moduleTypes?: ModuleTypes;
  menu: MenuData | null;
  businessCard: Parameters<typeof BusinessCardView>[0]["card"] | null;
  wifiConfig: Parameters<typeof WifiConnect>[0]["wifiConfig"] | null;
  reviewRouting: ReviewRoutingConfig;
  customPages?: CustomPageItem[];
  extraMenus?: MenuData[];
  extraBusinessCards?: Parameters<typeof BusinessCardView>[0]["card"][];
  extraWifiConfigs?: Parameters<typeof WifiConnect>[0]["wifiConfig"][];
  forms?: FormViewData[];
  platformUrls: {
    yandexMapsUrl: string | null;
    twoGisUrl: string | null;
    avitoUrl: string | null;
  };
  watermarkEnabled: boolean;
  /** Платный доступ закончился — вместо подписи показываем блок-ссылку. */
  micrositePromo?: boolean;
  tipsConfig?: {
    tipsType: string | null;
    tipsPhone?: string | null;
    tipsBankName?: string | null;
    tipsUrl?: string | null;
    employees?: {
      id: string;
      name: string;
      photoUrl?: string | null;
      paymentType: string;
      paymentUrl?: string | null;
      phone?: string | null;
      bankName?: string | null;
    }[];
  };
  showPromo?: boolean;
  promoCode?: string;
  pdConsent?: PdConsent;
  initialSection?: string;
  /** When set (e.g. dashboard preview), section follows the active editor tab. */
  syncSection?: string;
  /** В превью кабинета: вместо молчаливого возврата на главную сказать, что раздел пуст. */
  showEmptySectionPlaceholder?: boolean;
  embedded?: boolean;
  isDemo?: boolean;
  brandColor?: string | null;
  pageAppearance?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  landingSubtitle?: string | null;
  address?: string | null;
  phone?: string | null;
  yandexMapsUrl?: string | null;
  workingHours?: unknown;
  /** Шаблон сайта для компьютера (`Establishment.siteTemplate`), пусто — по отрасли. */
  siteTemplate?: string | null;
  /** Фото первого экрана сайта, если отличается от обложки (демо). */
  siteCoverUrl?: string | null;
  /**
   * auto — на экране ≥1024 px сайт, на телефоне микросайт; desktop/mobile — принудительно
   * (превью в кабинете). При `embedded` всегда микросайт.
   */
  siteMode?: "auto" | "desktop" | "mobile";
  /** Адрес для QR «Сайт на телефоне»; undefined — текущий адрес, null — без QR. */
  sitePublicUrl?: string | null;
  /** Демо: плавающая панель выбора шаблона (и `?t=` / `?theme=` в адресе). */
  siteTemplateSwitcher?: boolean;
}


const BUILTIN_ICONS: Record<BuiltinModuleKey, typeof Coffee> = {
  menu: Coffee,
  review: Star,
  businessCard: CreditCard,
  wifi: Wifi,
  tips: Banknote,
};

const CUSTOM_ICONS = [FileText, CreditCard, Star, Wifi, Coffee];

function getCustomIcon(index: number) {
  return CUSTOM_ICONS[index % CUSTOM_ICONS.length];
}

export default function MicroLandingView({
  establishmentName,
  industry,
  establishmentId,
  qrCodeId,
  pageModules,
  moduleOrder,
  moduleLabels = {},
  moduleIcons = {},
  moduleTypes = {},
  menu,
  businessCard,
  wifiConfig,
  reviewRouting,
  customPages = [],
  extraMenus = [],
  extraBusinessCards = [],
  extraWifiConfigs = [],
  forms = [],
  platformUrls,
  watermarkEnabled,
  micrositePromo = false,
  tipsConfig,
  showPromo,
  promoCode,
  pdConsent,
  initialSection,
  syncSection,
  showEmptySectionPlaceholder = false,
  embedded,
  isDemo = false,
  brandColor,
  pageAppearance,
  logoUrl,
  coverUrl,
  landingSubtitle,
  address,
  phone,
  yandexMapsUrl,
  workingHours,
  siteTemplate,
  siteCoverUrl,
  siteMode = "auto",
  sitePublicUrl,
  siteTemplateSwitcher = false,
}: MicroLandingViewProps) {
  const parsedHours = parseWorkingHours(workingHours);
  const wideScreen = useWideScreen();
  const initialSearch = useInitialSearch();
  const demoFromUrl = useMemo(() => {
    type DemoUrl = { template: SiteTemplateId | null; appearance: "light" | "dark" | null; bar: boolean };
    if (!siteTemplateSwitcher) return { template: null, appearance: null, bar: false } as DemoUrl;
    const params = new URLSearchParams(initialSearch);
    const tpl = params.get("t");
    const theme = params.get("theme");
    const result: DemoUrl = {
      template: isSiteTemplateId(tpl) ? tpl : null,
      appearance: theme === "dark" ? "dark" : theme === "light" ? "light" : null,
      bar: params.get("bar") !== "0",
    };
    return result;
  }, [siteTemplateSwitcher, initialSearch]);
  const [demoTemplateChoice, setDemoTemplate] = useState<SiteTemplateId | null>(null);
  const [demoAppearanceChoice, setDemoAppearance] = useState<"light" | "dark" | null>(null);
  const demoTemplate = demoTemplateChoice ?? demoFromUrl.template;
  const demoAppearance = demoAppearanceChoice ?? demoFromUrl.appearance;
  const demoBar = demoFromUrl.bar;

  const updateDemoParam = (key: string, value: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set(key, value);
    history.replaceState(null, "", url.toString());
  };
  const [section, setSectionState] = useState<string>(
    syncSection ?? initialSection ?? "home"
  );

  useEffect(() => {
    if (syncSection !== undefined) {
      setSectionState(syncSection);
    }
  }, [syncSection]);

  useEffect(() => {
    if (!establishmentId) return;
    if (menu?.id && menuNeedsDeferredLoad(menu)) {
      prefetchPublicMenu(establishmentId, menu.id);
    }
    for (const m of extraMenus) {
      if (m.id && menuNeedsDeferredLoad(m)) {
        prefetchPublicMenu(establishmentId, m.id);
      }
    }
  }, [establishmentId, menu, extraMenus]);

  const renderMenuSection = (
    menuData: MenuData,
    sectionActive: boolean
  ) => {
    const common = {
      establishmentName,
      embedded,
      establishmentId,
      qrCodeId,
      isDemo,
      pdConsent,
      isBg: !!coverUrl,
      brandColor,
      pageAppearance,
      watermarkEnabled,
    };
    if (menuNeedsDeferredLoad(menuData) && menuData.id) {
      return (
        <LazyMenuView
          menuStub={menuData}
          active={sectionActive}
          prefetch
          {...common}
        />
      );
    }
    return <MenuView menu={menuData} {...common} />;
  };

  // Sync section with URL ?s= param (skip when embedded or initialSection is pinned)
  useEffect(() => {
    if (embedded || initialSection) return;
    const params = new URLSearchParams(window.location.search);
    const s = params.get("s");
    if (s && s !== "home") setSectionState(s);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setSection = useCallback((key: string) => {
    setSectionState(key);
    if (!embedded && !initialSection) {
      const url = new URL(window.location.href);
      if (key === "home") {
        url.searchParams.delete("s");
      } else {
        url.searchParams.set("s", key);
      }
      history.replaceState(null, "", url.toString());
      // Метрика владельца засчитывает раздел как просмотр страницы (`OwnerMetrika`).
      window.dispatchEvent(new Event(OWNER_METRIKA_SECTION_EVENT));
    }
  }, [embedded, initialSection]);

  const { theme, dark } = useBrandThemeScan({ brandColor, pageAppearance });
  const themeProps = { brandColor, pageAppearance };
  const subtitleText = resolveLandingSubtitle(landingSubtitle);

  const showBackToHome = section !== "home" && !initialSection;
  const goHome = () => setSection("home");

  const customPageMap = new Map(customPages.map((p) => [p.id, p]));
  const extraMenuMap = new Map(extraMenus.map((m) => [m.id, m]));
  const extraBcMap = new Map(extraBusinessCards.map((bc) => [bc.id, bc]));
  const extraWifiMap = new Map(extraWifiConfigs.map((wc) => [wc.id, wc]));
  const formsMap = new Map(forms.map((f) => [f.id, f]));

  const hasContent: Record<string, boolean> = {
    menu: menuHasLandingContent(menu),
    review: true,
    businessCard: !!businessCard,
    wifi: !!wifiConfig,
    tips: !!tipsConfig?.tipsType,
  };
  customPages.forEach((p) => {
    hasContent[`custom-${p.id}`] =
      p.type === "LINK" ? !!p.url : p.type === "FILE" ? !!p.fileAsset : p.type === "BLOCKS" ? pageBlocksHaveContent(p.content) : !!p.content;
  });
  for (const [key, info] of Object.entries(moduleTypes)) {
    if (info.type === "menu") {
      hasContent[key] = menuHasLandingContent(extraMenuMap.get(info.instanceId) ?? null);
    } else if (info.type === "businessCard") hasContent[key] = !!extraBcMap.get(info.instanceId);
    else if (info.type === "wifi") hasContent[key] = !!extraWifiMap.get(info.instanceId);
    else if (info.type === "form") hasContent[key] = !!formsMap.get(info.instanceId);
  }

  const getLabel = (key: string): string => {
    if (isBuiltinModuleKey(key)) return getModuleLabel(key, moduleLabels);
    const cId = customModuleKeyToId(key);
    if (cId) return customPageMap.get(cId)?.menuItemLabel ?? "Страница";
    if (isTypedModuleKey(key, moduleTypes)) {
      const info = moduleTypes[key];
      if (info.type === "menu") return extraMenuMap.get(info.instanceId)?.title || "Меню";
      if (info.type === "businessCard") return extraBcMap.get(info.instanceId)?.fullName || "Визитка";
      if (info.type === "wifi") return extraWifiMap.get(info.instanceId)?.ssid || "Wi-Fi";
      if (info.type === "form") return formsMap.get(info.instanceId)?.title || "Форма";
    }
    return key;
  };

  const sectionContent: React.ReactNode = (() => {
    if (section !== "home" && !hasContent[section]) return null;

    if (section === "menu" && menuHasLandingContent(menu)) {
      return renderMenuSection(menu!, true);
    }

    if (section === "businessCard" && businessCard) {
      return (
        <BusinessCardView card={businessCard} qrCode="" showContactForm={false} pdConsent={pdConsent} brandColor={brandColor} pageAppearance={pageAppearance} isBg={!!coverUrl} watermarkEnabled={watermarkEnabled} />
      );
    }

    if (section === "wifi" && wifiConfig) {
      return <WifiConnect wifiConfig={wifiConfig} {...themeProps} isBg={!!coverUrl} watermarkEnabled={watermarkEnabled} />;
    }

    if (section === "review") {
      return (
        <ScanFlow
          establishmentName={establishmentName}
          industry={industry}
          establishmentId={establishmentId}
          qrCodeId={qrCodeId}
          reviewRouting={reviewRouting}
          platformUrls={platformUrls}
          watermarkEnabled={watermarkEnabled}
          showPromo={!!showPromo}
          promoCode={promoCode}
          isDemo={isDemo}
          pdConsent={pdConsent}
          {...themeProps}
          isBg={!!coverUrl}
        />
      );
    }

    if (section === "tips" && tipsConfig?.tipsType) {
      if (tipsConfig.tipsType === "EMPLOYEES" && tipsConfig.employees?.length) {
        return (
          <TipsEmployeesView
            employees={tipsConfig.employees.map((e) => ({
              ...e,
              paymentType: (e.paymentType === "LINK" ? "LINK" : "PHONE") as "LINK" | "PHONE",
            }))}
            establishmentName={establishmentName}
            brandColor={brandColor ?? undefined}
            pageAppearance={
              pageAppearance === "dark" ? "dark" : pageAppearance === "light" ? "light" : undefined
            }
          />
        );
      }
      return (
        <TipsView
          tipsType={(tipsConfig.tipsType as "REDIRECT" | "PHONE") || "PHONE"}
          tipsPhone={tipsConfig.tipsPhone}
          tipsBankName={tipsConfig.tipsBankName}
          redirectUrl={tipsConfig.tipsUrl}
          establishmentName={establishmentName}
          brandColor={brandColor ?? undefined}
          pageAppearance={
            pageAppearance === "dark" ? "dark" : pageAppearance === "light" ? "light" : undefined
          }
        />
      );
    }

    const customId = customModuleKeyToId(section);
    if (customId && hasContent[section]) {
      const page = customPageMap.get(customId);
      if (page) {
        if (page.type === "FILE" && page.fileAsset) {
          return (
            <FileDownloadView
              file={page.fileAsset}
              establishmentName={establishmentName}
              {...themeProps}
            />
          );
        }
        if (page.type === "LINK") {
          const href = page.url || "#";
          return (
            <div
              className={
                embedded
                  ? "flex-1 p-4 relative z-10 min-h-[inherit] flex flex-col items-center justify-center text-center gap-3"
                  : "flex-1 px-4 pt-6 pb-10 max-w-2xl mx-auto relative z-10 min-h-[inherit] flex flex-col items-center justify-center text-center gap-3"
              }
              style={scanRootStyle(theme, { isBg: !!coverUrl, embedded })}
            >
              <ExternalLink
                className="w-8 h-8 opacity-80"
                style={{ color: headingColor(!!coverUrl) }}
              />
              <p
                className={`font-medium ${embedded ? "text-sm" : "text-base"}`}
                style={{ color: headingColor(!!coverUrl) }}
              >
                Редирект на внешнюю ссылку
              </p>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={`break-all underline underline-offset-2 hover:opacity-80 ${embedded ? "text-xs" : "text-sm"}`}
                style={{ color: mutedColor(!!coverUrl) }}
              >
                {page.url || "URL не указан"}
              </a>
              <p
                className={`opacity-70 ${embedded ? "text-[11px]" : "text-xs"}`}
                style={{ color: mutedColor(!!coverUrl) }}
              >
                При сканировании гость сразу перейдёт по этой ссылке
              </p>
            </div>
          );
        }
        if (page.type === "BLOCKS") {
          return (
            <BlocksPageView
              title={page.title}
              content={page.content}
              forms={forms}
              qrCodeId={qrCodeId}
              // Превью редактора (qrCodeId="preview") — голос не сохраняем, как в демо.
              isDemo={isDemo || qrCodeId === "preview"}
              embedded={embedded}
              pdConsent={pdConsent}
              {...themeProps}
              isBg={!!coverUrl}
            />
          );
        }
        return (
          <CustomPageView
            title={page.title}
            content={page.content}
            embedded={embedded}
            {...themeProps}
            isBg={!!coverUrl}
          />
        );
      }
    }

    if (isTypedModuleKey(section, moduleTypes)) {
      const info = moduleTypes[section];
      if (info) {
        if (info.type === "menu") {
          const extraMenu = extraMenuMap.get(info.instanceId);
          if (extraMenu && menuHasLandingContent(extraMenu)) {
            return renderMenuSection(extraMenu, true);
          }
        }
        if (info.type === "businessCard") {
          const extraBc = extraBcMap.get(info.instanceId);
          if (extraBc) {
            return (
              <BusinessCardView card={extraBc} qrCode="" showContactForm={false} pdConsent={pdConsent} brandColor={brandColor} pageAppearance={pageAppearance} isBg={!!coverUrl} watermarkEnabled={watermarkEnabled} />
            );
          }
        }
        if (info.type === "wifi") {
          const extraWc = extraWifiMap.get(info.instanceId);
          if (extraWc) {
            return <WifiConnect wifiConfig={extraWc} {...themeProps} isBg={!!coverUrl} watermarkEnabled={watermarkEnabled} />;
          }
        }
        if (info.type === "form") {
          const form = formsMap.get(info.instanceId);
          if (form) {
            return (
              <FormView
                form={form}
                qrCodeId={qrCodeId}
                isDemo={isDemo}
                embedded={embedded}
                isBg={!!coverUrl}
                pdConsent={pdConsent}
                {...themeProps}
              />
            );
          }
        }
      }
    }

    return null;
  })();

  const enabledModules = resolveEnabledModuleOrder(
    pageModules,
    customPages,
    moduleOrder,
    moduleTypes,
    forms
  );

  const visibleModules = enabledModules.filter((key) => hasContent[key]);

  const getIcon = (key: string, idx: number) => {
    if (isBuiltinModuleKey(key)) {
      if (moduleIcons[key]) return null;
      return BUILTIN_ICONS[key];
    }
    if (isTypedModuleKey(key, moduleTypes)) {
      const info = moduleTypes[key];
      if (info.type === "menu") return Coffee;
      if (info.type === "businessCard") return CreditCard;
      if (info.type === "wifi") return Wifi;
      if (info.type === "form") return ClipboardList;
    }
    const cId = customModuleKeyToId(key);
    if (cId) {
      const p = customPageMap.get(cId);
      if (p?.icon) return null;
      if (p?.type === "LINK") return ExternalLink;
      if (p?.type === "FILE") return Download;
    }
    return getCustomIcon(idx);
  };

  const getEmoji = (key: string): string | null => {
    if (isBuiltinModuleKey(key)) return moduleIcons[key] ?? null;
    const cId = customModuleKeyToId(key);
    if (!cId) return null;
    return customPageMap.get(cId)?.icon ?? null;
  };

  const renderMobile = (): React.ReactNode => {
  if (sectionContent) {
    return (
      <LandingSectionShell showBack={showBackToHome} onBack={goHome} embedded={embedded} theme={theme} dark={dark} coverUrl={coverUrl}>
        {sectionContent}
      </LandingSectionShell>
    );
  }

  if (showEmptySectionPlaceholder && section !== "home") {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center min-h-[inherit]"
        style={scanRootStyle(theme, { isBg: !!coverUrl, embedded })}
      >
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center"
          style={iconBoxStyle(!!coverUrl)}
        >
          <Pencil className="w-5 h-5" />
        </div>
        <p className="text-sm font-semibold" style={{ color: headingColor(!!coverUrl) }}>
          Раздел «{getLabel(section)}» не заполнен
        </p>
        <p className="text-xs leading-relaxed" style={{ color: mutedColor(!!coverUrl) }}>
          Заполните его в редакторе слева — тогда раздел появится здесь и на микросайте.
          Пока он пуст, гость его не увидит.
        </p>
      </div>
    );
  }

  const wrapperClass = embedded
    ? "overflow-hidden relative flex flex-col flex-1 min-h-full"
    : "min-h-screen relative";

  const isBg = !!coverUrl;

  return (
    <div
      className={wrapperClass}
      style={scanRootStyle(theme, { isBg, embedded })}
    >
      {coverUrl && (
        <div className="absolute inset-0 z-0 overflow-hidden rounded-[inherit]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coverUrl} alt="Background" className={`w-full h-full object-cover ${embedded ? "absolute" : "fixed"} inset-0`} />
          <div className={`${embedded ? "absolute" : "fixed"} inset-0`} style={coverOverlayStyle()} />
        </div>
      )}

      {isDemo && !embedded && (
        <div
          className="fixed top-3 right-3 z-30 px-2.5 py-1 rounded-full text-[10px] font-semibold tracking-wider uppercase shadow-md backdrop-blur"
          style={{ backgroundColor: "rgba(17,24,39,0.85)", color: "#fff" }}
        >
          Demo
        </div>
      )}
      <div className={`relative z-10 flex flex-col flex-1 ${embedded ? "p-4" : "px-4 pt-10 pb-8 max-w-md mx-auto w-full"}`}>
        <div className="flex flex-col items-center">
          {logoUrl && (
            <div
              className={`rounded-full overflow-hidden border-2 shadow-lg flex items-center justify-center ${embedded ? "w-16 h-16 mb-3" : "w-24 h-24 mb-5"}`}
              style={
                isBg
                  ? { borderColor: "rgba(255,255,255,0.25)", backgroundColor: "#fff" }
                  : { borderColor: "var(--brand-border)", backgroundColor: "var(--brand-surface)" }
              }
            >
              <NextImage
                src={logoUrl}
                alt="Logo"
                width={96}
                height={96}
                className="w-full h-full object-cover"
                priority
                unoptimized={!logoUrl.startsWith("https://app.qrstars.ru/storage") && !logoUrl.startsWith("https://s3.qrstars.ru")}
              />
            </div>
          )}
          <h1
            className={`font-bold text-center ${embedded ? "text-lg" : "text-2xl"}`}
            style={{ color: headingColor(isBg) }}
          >
            {establishmentName}
          </h1>
          <p
            className={`text-center mt-1 ${embedded ? "text-xs" : "text-sm"}`}
            style={{ color: mutedColor(isBg) }}
          >
            {subtitleText}
          </p>
          {(address || phone || parsedHours) && (
            <div
              className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 ${embedded ? "mt-2 text-[11px]" : "mt-3 text-xs"}`}
              style={{ color: mutedColor(isBg) }}
            >
              {parsedHours && (
                <OpenStatusIndicator
                  workingHours={parsedHours}
                  color={mutedColor(isBg)}
                  embedded={embedded}
                />
              )}
              {address && (
                <a
                  href={yandexMapsUrl || `https://yandex.ru/maps/?text=${encodeURIComponent(address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:opacity-80 active:opacity-70 transition-opacity max-w-full"
                  style={{ color: mutedColor(isBg) }}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{address}</span>
                </a>
              )}
              {phone && (
                <a
                  href={`tel:${phone.replace(/[^+\d]/g, "")}`}
                  className="inline-flex items-center gap-1 hover:opacity-80 active:opacity-70 transition-opacity"
                  style={{ color: mutedColor(isBg) }}
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span>{phone}</span>
                </a>
              )}
            </div>
          )}
        </div>

        <div className={`space-y-3 w-full ${embedded ? "mt-5" : "mt-8"}`}>
          {visibleModules.map((key, idx) => {
            const Icon = getIcon(key, idx);
            const emoji = getEmoji(key);
            const isHero = idx === 0;
            const isLink = (() => {
              const cId = customModuleKeyToId(key);
              if (!cId) return false;
              return customPageMap.get(cId)?.type === "LINK";
            })();
            const linkUrl = (() => {
              const cId = customModuleKeyToId(key);
              if (!cId) return null;
              const p = customPageMap.get(cId);
              return p?.type === "LINK" ? p.url : null;
            })();
            const handleClick = () => {
              if (isLink && linkUrl) {
                window.open(linkUrl, "_blank");
                return;
              }
              setSection(key);
            };

            const heroStyle: React.CSSProperties = isHero
              ? {
                  backgroundColor: "var(--brand-600)",
                  borderColor: "var(--brand-700)",
                  color: "#ffffff",
                }
              : moduleButtonStyle(isBg);
            const heroIconStyle: React.CSSProperties = isHero
              ? { backgroundColor: "rgba(255,255,255,0.18)", color: "#ffffff" }
              : iconBoxStyle(isBg);
            const labelColor = isHero ? "#ffffff" : headingColor(isBg);
            const chevronColor = isHero ? "rgba(255,255,255,0.85)" : submutedColor(isBg);

            return (
              <button
                key={key}
                type="button"
                onClick={handleClick}
                className={`w-full flex items-center gap-4 rounded-2xl border text-left transition-all backdrop-blur-md hover:shadow-md hover:opacity-95 ${
                  isHero ? "shadow-lg" : "shadow-sm"
                } ${embedded ? (isHero ? "p-3.5" : "p-3") : isHero ? "p-5" : "p-4"}`}
                style={heroStyle}
              >
                <div
                  className={`rounded-xl flex items-center justify-center shrink-0 ${
                    embedded
                      ? isHero ? "w-10 h-10" : "w-9 h-9"
                      : isHero ? "w-14 h-14" : "w-12 h-12"
                  }`}
                  style={heroIconStyle}
                >
                  {emoji ? (
                    <span className={embedded ? "text-base" : isHero ? "text-2xl" : "text-xl"}>{emoji}</span>
                  ) : Icon ? (
                    <Icon className={embedded ? "w-4 h-4" : isHero ? "w-7 h-7" : "w-6 h-6"} />
                  ) : null}
                </div>
                <div className="flex-1 min-w-0">
                  <p
                    className={`font-semibold ${embedded ? "text-sm" : isHero ? "text-lg" : ""}`}
                    style={{ color: labelColor }}
                  >
                    {getLabel(key)}
                  </p>
                </div>
                <ChevronRight
                  className="w-5 h-5 shrink-0"
                  style={{ color: chevronColor }}
                />
              </button>
            );
          })}
        </div>

        {/* Демо показывает микросайт как у PRO-владельца — без подписи. */}
        {!embedded && !isDemo && watermarkEnabled && (
          <div className="mt-auto pt-8 pb-2 w-full">
            {/* Заметный блок — только после окончания платного доступа.
                Legacy-микросайты остаются со скромной подписью, как раньше. */}
            {micrositePromo ? (
              <a
                href="https://qrstars.ru?utm_source=microsite&utm_medium=watermark"
                target="_blank"
                rel="noopener noreferrer"
                className="block text-center pt-2 pb-1 transition-opacity hover:opacity-80"
              >
                <p
                  className="text-[11px] uppercase tracking-wide"
                  style={{ color: submutedColor(isBg) }}
                >
                  Сделано в QrStars
                </p>
                <p className="mt-0.5 text-xs font-medium" style={{ color: mutedColor(isBg) }}>
                  Свой микросайт для бизнеса →
                </p>
              </a>
            ) : (
              <p className="text-center text-xs" style={{ color: submutedColor(isBg) }}>
                Сделано в QrStars.ru
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  };

  if (embedded || siteMode === "mobile") {
    return renderMobile();
  }

  // ── Сайт для компьютера ──────────────────────────────────────────────
  const template: SiteTemplateId = demoTemplate ?? resolveSiteTemplate(siteTemplate, industry);
  const appearance: "light" | "dark" = demoAppearance ?? (pageAppearance === "dark" ? "dark" : "light");

  const menuInline =
    visibleModules.includes("menu") && menu && menuHasLandingContent(menu) && !menuNeedsDeferredLoad(menu)
      ? menu
      : null;
  const cardVisible = visibleModules.includes("businessCard") && businessCard ? businessCard : null;
  const aboutPage = customPages.find(
    (p) =>
      visibleModules.includes(`custom-${p.id}`) &&
      p.type !== "LINK" &&
      p.type !== "FILE" &&
      // Страница из блоков — отдельный раздел-карточка, не HTML-блок «О нас».
      p.type !== "BLOCKS" &&
      !!p.content?.trim()
  );
  const aboutKey = aboutPage ? `custom-${aboutPage.id}` : null;
  const about = aboutPage
    ? {
        title: aboutPage.title || aboutPage.menuItemLabel || "О нас",
        html: aboutPage.content,
        text: null,
        kicker: aboutPage.menuItemLabel || undefined,
      }
    : cardVisible?.about
      ? { title: "О нас", html: null, text: cardVisible.about }
      : null;

  const linkUrlFor = (key: string): string | null => {
    const cId = customModuleKeyToId(key);
    if (!cId) return null;
    const page = customPageMap.get(cId);
    return page?.type === "LINK" ? page.url ?? null : null;
  };

  const siteModules: SiteModuleLink[] = visibleModules
    .filter((key) => {
      if (key === "review") return false;
      if (key === "businessCard") return false;
      if (key === "menu" && menuInline) return false;
      if (key === aboutKey) return false;
      return true;
    })
    .map((key, idx) => ({
      key,
      label: getLabel(key),
      emoji: getEmoji(key),
      Icon: getIcon(key, idx),
      href: linkUrlFor(key),
    }));

  const firstKey = visibleModules[0] ?? null;
  const primaryAction: SiteAction | null = (() => {
    if (!firstKey) return null;
    if (firstKey === "menu") return menuInline ? { label: "Смотреть меню", anchor: "site-menu" } : { label: getLabel("menu"), section: "menu" };
    if (firstKey === "review") return { label: "Оставить отзыв", anchor: "site-reviews" };
    if (firstKey === "businessCard") return { label: "Контакты", anchor: "site-contacts" };
    if (firstKey === aboutKey) return { label: getLabel(firstKey), anchor: "site-about" };
    const href = linkUrlFor(firstKey);
    if (href) return { label: getLabel(firstKey), href };
    return { label: getLabel(firstKey), section: firstKey };
  })();

  const platformLinks = [
    platformUrls.yandexMapsUrl ? { label: "Яндекс Картах", href: platformUrls.yandexMapsUrl } : null,
    platformUrls.twoGisUrl ? { label: "2ГИС", href: platformUrls.twoGisUrl } : null,
  ].filter((l): l is { label: string; href: string } => !!l && /^https?:\/\//i.test(l.href));

  const rawSubtitle = landingSubtitle?.trim() || null;
  const isBgSection = !!coverUrl;

  const desktopNode = (
    <DesktopSite
      template={template}
      appearance={appearance}
      brandColor={theme.accentHex}
      name={establishmentName}
      subtitle={rawSubtitle}
      logoUrl={logoUrl}
      heroImageUrl={siteCoverUrl ?? coverUrl}
      address={address || cardVisible?.address || null}
      phone={phone || cardVisible?.phone || null}
      email={cardVisible?.email || null}
      mapsUrl={yandexMapsUrl}
      workingHours={parsedHours}
      platformLinks={platformLinks}
      menu={
        menuInline
          ? {
              title: menuInline.title,
              description: menuInline.description,
              cartEnabled: !!menuInline.cartEnabled,
              items: menuInline.items.filter((i) => !i.hidden),
            }
          : null
      }
      menuKey={menuInline ? "menu" : null}
      services={cardVisible?.services ?? []}
      about={about}
      messengers={cardVisible ? cardMessengerButtons(cardVisible) : []}
      primaryAction={primaryAction}
      modules={siteModules}
      reviewKey={visibleModules.includes("review") ? "review" : null}
      onOpenSection={setSection}
      onHome={goHome}
      section={section !== "home" && sectionContent ? { label: getLabel(section), node: sectionContent } : null}
      sectionFrame={{
        style: scanRootStyle(theme, { isBg: isBgSection }),
        coverUrl: coverUrl ?? null,
        overlayStyle: coverOverlayStyle(),
      }}
      watermark={isDemo || !watermarkEnabled ? "none" : micrositePromo ? "promo" : "small"}
      publicUrl={sitePublicUrl}
      overlay={
        siteTemplateSwitcher && demoBar ? (
          <SiteTemplateSwitcher
            template={template}
            appearance={appearance}
            onTemplate={(id) => {
              setDemoTemplate(id);
              updateDemoParam("t", id);
            }}
            onAppearance={(a) => {
              setDemoAppearance(a);
              updateDemoParam("theme", a);
            }}
            ctaHref="https://app.qrstars.ru/register?plan=pro&utm_source=qrstars&utm_medium=demo&utm_campaign=desktop_site"
          />
        ) : null
      }
    />
  );

  if (siteMode === "desktop") return desktopNode;

  // До гидрации рендерим обе версии и прячем лишнюю CSS-ом (сервер не знает ширину экрана),
  // после — только нужную, чтобы разделы не монтировались дважды.
  if (wideScreen === true) return desktopNode;
  if (wideScreen === false) return renderMobile();
  return (
    <>
      <div className="lg:hidden">{renderMobile()}</div>
      <div className="hidden lg:block">{desktopNode}</div>
    </>
  );
}

function LandingSectionShell({
  showBack,
  onBack,
  embedded,
  theme,
  dark,
  coverUrl,
  children,
}: {
  showBack: boolean;
  onBack: () => void;
  embedded?: boolean;
  theme: BrandTheme;
  dark: boolean;
  coverUrl?: string | null;
  children: React.ReactNode;
}) {
  if (!showBack) {
    return <>{children}</>;
  }

  const isBg = !!coverUrl;

  return (
    <div
      className={embedded ? "flex flex-col relative min-h-[inherit]" : "min-h-screen flex flex-col relative"}
      style={scanRootStyle(theme, { isBg, embedded })}
    >
      {coverUrl && (
        <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden rounded-[inherit]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coverUrl} alt="Background" className={`w-full h-full object-cover ${embedded ? "absolute" : "fixed"} inset-0`} />
          <div className={`${embedded ? "absolute" : "fixed"} inset-0`} style={coverOverlayStyle()} />
        </div>
      )}

      <div
        className={`shrink-0 backdrop-blur-md border-b relative z-20 ${embedded ? "px-2 py-2" : "px-4 py-3"}`}
        style={headerBarStyle(isBg, dark)}
      >
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-1.5 font-medium active:opacity-70 transition-colors hover:opacity-80 ${
            embedded ? "text-xs" : "text-sm"
          }`}
          style={isBg || dark ? { color: "var(--brand-300)" } : accentTextStyle()}
        >
          <ArrowLeft className={embedded ? "w-3.5 h-3.5" : "w-4 h-4"} />
          На главную
        </button>
      </div>
      <div className="flex-1 min-h-0 relative z-10 flex flex-col">{children}</div>
    </div>
  );
}
