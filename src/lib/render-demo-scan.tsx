import { redirect } from "next/navigation";
import {
  type DemoQrSlug,
  demoBusinessCard,
  demoMasterCard,
  demoCustomPages,
  demoFileAsset,
  demoMenu,
  demoPageModules,
  demoModuleIcons,
  demoRedirectUrl,
  demoReviewScan,
  demo2GisReviewScan,
  demoWifiConfig,
  isDemoQrCode,
  demo2Menu,
  demo2BusinessCard,
  demo2WifiConfig,
  demo2FileAsset,
  demo2PageModules,
  demo2ModuleIcons,
  demo2CustomPages,
  demo2ReviewScan,
  demo2RedirectUrl,
  demo3Menu,
  demo3BusinessCard,
  demo3WifiConfig,
  demo3FileAsset,
  demo3PageModules,
  demo3ModuleIcons,
  demo3CustomPages,
  demo3ReviewScan,
  demo3RedirectUrl,
  demoForm,
  demo2Form,
  demo3Form,
  demoModuleTypes,
  demo2ModuleTypes,
  demo3ModuleTypes,
  demoTipsConfig,
  demoTipsEmployees,
  demoWorkingHours,
  demo2WorkingHours,
  demo3WorkingHours,
  demoSellerName,
  demoSellerMenu,
  demoSellerForm,
  demoSellerCustomPages,
  demoSellerPageModules,
  demoSellerModuleIcons,
  demoSellerModuleTypes,
  demoSellerModuleOrder,
  demoSellerWorkingHours,
} from "@/lib/demo-qrcodes";

export interface DemoScanOptions {
  /** `/q/demo-form?t=guest_survey` — какой шаблон формы показать. */
  formTemplate?: string;
  /** `?bar=0` — без панели переключения шаблонов (для iframe на лендинге). */
  hideBar?: boolean;
}

export async function renderDemoScan(code: string, options: DemoScanOptions = {}) {
  if (!isDemoQrCode(code)) {
    return null;
  }

  const slug = code as DemoQrSlug;

  switch (slug) {
    case "demo-landing": {
      const MicroLandingView = (await import("@/components/scan/MicroLandingView")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      return (
        <MicroLandingView
          establishmentName={demoReviewScan.establishmentName}
          establishmentId={demoReviewScan.establishmentId}
          qrCodeId="demo-landing"
          industry="HORECA"
          siteTemplate="showcase"
          siteCoverUrl={"/covers/coffee.jpg"}
          sitePublicUrl="https://app.qrstars.ru/q/demo-landing"
          siteTemplateSwitcher
          pageModules={demoPageModules}
          moduleOrder={null}
          moduleIcons={demoModuleIcons}
          moduleTypes={demoModuleTypes}
          forms={[demoForm]}
          menu={demoMenu}
          businessCard={demoBusinessCard}
          wifiConfig={demoWifiConfig}
          reviewRouting={parseReviewRouting(demoReviewScan.reviewRouting)}
          customPages={demoCustomPages}
          platformUrls={demoReviewScan.platformUrls}
          watermarkEnabled={demoReviewScan.watermarkEnabled}
          showPromo={demoReviewScan.showPromo}
          promoCode={demoReviewScan.promoCode}
          tipsConfig={demoTipsConfig}
          isDemo
          brandColor="#4f46e5"
          pageAppearance="light"
          landingSubtitle="Кофе на зерне собственной обжарки • Открыто до 22:00"
          address={demoBusinessCard.address}
          phone={demoBusinessCard.phone}
          yandexMapsUrl={demoReviewScan.platformUrls.yandexMapsUrl}
          workingHours={demoWorkingHours}
        />
      );
    }

    case "demo-redirect":
      redirect(demoRedirectUrl);

    case "demo-business-card": {
      const BusinessCardView = (await import("@/components/scan/BusinessCardView")).default;
      return <BusinessCardView card={demoBusinessCard} brandColor="#4f46e5" pageAppearance="light" site={{ template: "showcase", watermark: "none", publicUrl: "https://app.qrstars.ru/q/demo-business-card", switcher: true }} />;
    }

    case "demo-master": {
      const BusinessCardView = (await import("@/components/scan/BusinessCardView")).default;
      return (
        <BusinessCardView
          card={demoMasterCard}
          qrCode="demo-master"
          shareUrl="https://app.qrstars.ru/q/demo-master"
          showContactForm
          brandColor="#0369a1"
          pageAppearance="light"
          site={{ template: "classic", watermark: "none", publicUrl: "https://app.qrstars.ru/q/demo-master", switcher: true }}
        />
      );
    }

    case "demo-wifi": {
      const WifiConnect = (await import("@/components/scan/WifiConnect")).default;
      return <WifiConnect wifiConfig={demoWifiConfig} brandColor="#4f46e5" pageAppearance="light" />;
    }

    case "demo-file": {
      const FileDownloadView = (await import("@/components/scan/FileDownloadView")).default;
      return (
        <FileDownloadView file={demoFileAsset} establishmentName="Кофейня «Бобр»" brandColor="#4f46e5" pageAppearance="light" />
      );
    }

    case "demo-menu": {
      const MenuView = (await import("@/components/scan/MenuView")).default;
      return (
        <MenuView menu={demoMenu} establishmentName="Кофейня «Бобр»" brandColor="#4f46e5" pageAppearance="light" isDemo />
      );
    }

    case "demo-form": {
      const FormView = (await import("@/components/scan/FormView")).default;
      const { FORM_PRESETS, getPreset } = await import("@/lib/form-config");
      const preset = getPreset(options.formTemplate) ?? getPreset("guest_survey") ?? FORM_PRESETS[0];
      const form = (
        <FormView
          form={{
            id: "demo-form",
            title: preset.title,
            description: "Демо: ответ никуда не отправится.",
            submitLabel: preset.submitLabel,
            successMessage: preset.successMessage,
            enabled: true,
            fields: preset.fields.map((f, i) => ({
              id: `demo-${i}`,
              label: f.label,
              placeholder: f.placeholder ?? null,
              helpText: f.helpText ?? null,
              type: f.type,
              required: f.required,
              options: f.options ?? null,
              order: i,
            })),
          }}
          isDemo
          brandColor="#4f46e5"
          pageAppearance="light"
        />
      );
      if (options.hideBar) return form;
      return (
        <div>
          <nav
            aria-label="Шаблоны форм"
            className="sticky top-0 z-10 flex gap-2 overflow-x-auto border-b border-gray-200 bg-white/95 px-3 py-2 backdrop-blur"
          >
            {FORM_PRESETS.filter((p) => p.id !== "blank").map((p) => (
              <a
                key={p.id}
                href={`/q/demo-form?t=${p.id}`}
                aria-current={p.id === preset.id ? "page" : undefined}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium ${
                  p.id === preset.id
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-gray-200 bg-white text-gray-700 hover:border-indigo-300"
                }`}
              >
                {p.emoji} {p.name}
              </a>
            ))}
          </nav>
          {form}
        </div>
      );
    }

    case "demo-review": {
      const ScanFlow = (await import("@/components/scan/ScanFlow")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      return (
        <ScanFlow
          establishmentName={demoReviewScan.establishmentName}
          establishmentId={demoReviewScan.establishmentId}
          qrCodeId={demoReviewScan.qrCodeId}
          reviewRouting={parseReviewRouting(demoReviewScan.reviewRouting)}
          platformUrls={demoReviewScan.platformUrls}
          watermarkEnabled={demoReviewScan.watermarkEnabled}
          showPromo={demoReviewScan.showPromo}
          promoCode={demoReviewScan.promoCode}
          isDemo
          brandColor="#4f46e5"
          pageAppearance="light"
        />
      );
    }

    case "demo-2gis": {
      const ScanFlow = (await import("@/components/scan/ScanFlow")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      return (
        <ScanFlow
          establishmentName={demo2GisReviewScan.establishmentName}
          establishmentId={demo2GisReviewScan.establishmentId}
          qrCodeId={demo2GisReviewScan.qrCodeId}
          reviewRouting={parseReviewRouting(demo2GisReviewScan.reviewRouting)}
          platformUrls={demo2GisReviewScan.platformUrls}
          watermarkEnabled={demo2GisReviewScan.watermarkEnabled}
          showPromo={demo2GisReviewScan.showPromo}
          promoCode={demo2GisReviewScan.promoCode}
          isDemo
          brandColor="#4f46e5"
          pageAppearance="light"
        />
      );
    }

    // ── Демо-набор №2: Шиномонтаж «Колесо» ──

    case "demo2-landing": {
      const MicroLandingView = (await import("@/components/scan/MicroLandingView")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      return (
        <MicroLandingView
          establishmentName={demo2ReviewScan.establishmentName}
          establishmentId={demo2ReviewScan.establishmentId}
          qrCodeId="demo2-landing"
          industry="AUTO"
          siteTemplate="bold"
          siteCoverUrl={"/covers/auto.jpg"}
          sitePublicUrl="https://app.qrstars.ru/q/demo2-landing"
          siteTemplateSwitcher
          pageModules={demo2PageModules}
          moduleOrder={null}
          moduleIcons={demo2ModuleIcons}
          moduleTypes={demo2ModuleTypes}
          forms={[demo2Form]}
          menu={demo2Menu}
          businessCard={demo2BusinessCard}
          wifiConfig={demo2WifiConfig}
          reviewRouting={parseReviewRouting(demo2ReviewScan.reviewRouting)}
          customPages={demo2CustomPages}
          platformUrls={demo2ReviewScan.platformUrls}
          watermarkEnabled={demo2ReviewScan.watermarkEnabled}
          showPromo={demo2ReviewScan.showPromo}
          promoCode={demo2ReviewScan.promoCode}
          isDemo
          brandColor="#ea580c"
          pageAppearance="light"
          landingSubtitle="Шиномонтаж за 20 минут • Запись и сезонное хранение"
          address={demo2BusinessCard.address}
          phone={demo2BusinessCard.phone}
          yandexMapsUrl={demo2ReviewScan.platformUrls.yandexMapsUrl}
          workingHours={demo2WorkingHours}
        />
      );
    }

    case "demo2-redirect":
      redirect(demo2RedirectUrl);

    case "demo2-business-card": {
      const BusinessCardView = (await import("@/components/scan/BusinessCardView")).default;
      return <BusinessCardView card={demo2BusinessCard} brandColor="#ea580c" pageAppearance="light" site={{ template: "bold", watermark: "none", publicUrl: "https://app.qrstars.ru/q/demo2-business-card", switcher: true }} />;
    }

    case "demo2-wifi": {
      const WifiConnect = (await import("@/components/scan/WifiConnect")).default;
      return <WifiConnect wifiConfig={demo2WifiConfig} brandColor="#ea580c" pageAppearance="light" />;
    }

    case "demo2-file": {
      const FileDownloadView = (await import("@/components/scan/FileDownloadView")).default;
      return (
        <FileDownloadView file={demo2FileAsset} establishmentName="Шиномонтаж «Колесо»" brandColor="#ea580c" pageAppearance="light" />
      );
    }

    case "demo2-menu": {
      const MenuView = (await import("@/components/scan/MenuView")).default;
      return (
        <MenuView menu={demo2Menu} establishmentName="Шиномонтаж «Колесо»" brandColor="#ea580c" pageAppearance="light" />
      );
    }

    case "demo2-review": {
      const ScanFlow = (await import("@/components/scan/ScanFlow")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      return (
        <ScanFlow
          establishmentName={demo2ReviewScan.establishmentName}
          establishmentId={demo2ReviewScan.establishmentId}
          qrCodeId={demo2ReviewScan.qrCodeId}
          reviewRouting={parseReviewRouting(demo2ReviewScan.reviewRouting)}
          platformUrls={demo2ReviewScan.platformUrls}
          watermarkEnabled={demo2ReviewScan.watermarkEnabled}
          showPromo={demo2ReviewScan.showPromo}
          promoCode={demo2ReviewScan.promoCode}
          isDemo
          brandColor="#ea580c"
          pageAppearance="light"
        />
      );
    }

    // ── Демо-набор №3: Стоматология «ДентаЛюкс» ──

    case "demo3-landing": {
      const MicroLandingView = (await import("@/components/scan/MicroLandingView")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      return (
        <MicroLandingView
          establishmentName={demo3ReviewScan.establishmentName}
          establishmentId={demo3ReviewScan.establishmentId}
          qrCodeId="demo3-landing"
          industry="CLINIC"
          siteTemplate="classic"
          sitePublicUrl="https://app.qrstars.ru/q/demo3-landing"
          siteTemplateSwitcher
          pageModules={demo3PageModules}
          moduleOrder={null}
          moduleIcons={demo3ModuleIcons}
          moduleTypes={demo3ModuleTypes}
          forms={[demo3Form]}
          menu={demo3Menu}
          businessCard={demo3BusinessCard}
          wifiConfig={demo3WifiConfig}
          reviewRouting={parseReviewRouting(demo3ReviewScan.reviewRouting)}
          customPages={demo3CustomPages}
          platformUrls={demo3ReviewScan.platformUrls}
          watermarkEnabled={demo3ReviewScan.watermarkEnabled}
          showPromo={demo3ReviewScan.showPromo}
          promoCode={demo3ReviewScan.promoCode}
          isDemo
          brandColor="#0369a1"
          pageAppearance="light"
          landingSubtitle="Современная стоматология • Приём без боли и очередей"
          address={demo3BusinessCard.address}
          phone={demo3BusinessCard.phone}
          yandexMapsUrl={demo3ReviewScan.platformUrls.yandexMapsUrl}
          workingHours={demo3WorkingHours}
        />
      );
    }

    case "demo3-redirect":
      redirect(demo3RedirectUrl);

    case "demo3-business-card": {
      const BusinessCardView = (await import("@/components/scan/BusinessCardView")).default;
      return <BusinessCardView card={demo3BusinessCard} brandColor="#0369a1" pageAppearance="light" site={{ template: "classic", watermark: "none", publicUrl: "https://app.qrstars.ru/q/demo3-business-card", switcher: true }} />;
    }

    case "demo3-wifi": {
      const WifiConnect = (await import("@/components/scan/WifiConnect")).default;
      return <WifiConnect wifiConfig={demo3WifiConfig} brandColor="#0369a1" pageAppearance="light" />;
    }

    case "demo3-file": {
      const FileDownloadView = (await import("@/components/scan/FileDownloadView")).default;
      return (
        <FileDownloadView file={demo3FileAsset} establishmentName="Стоматология «ДентаЛюкс»" brandColor="#0369a1" pageAppearance="light" />
      );
    }

    case "demo3-menu": {
      const MenuView = (await import("@/components/scan/MenuView")).default;
      return (
        <MenuView menu={demo3Menu} establishmentName="Стоматология «ДентаЛюкс»" brandColor="#0369a1" pageAppearance="light" />
      );
    }

    case "demo3-review": {
      const ScanFlow = (await import("@/components/scan/ScanFlow")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      return (
        <ScanFlow
          establishmentName={demo3ReviewScan.establishmentName}
          establishmentId={demo3ReviewScan.establishmentId}
          qrCodeId={demo3ReviewScan.qrCodeId}
          reviewRouting={parseReviewRouting(demo3ReviewScan.reviewRouting)}
          platformUrls={demo3ReviewScan.platformUrls}
          watermarkEnabled={demo3ReviewScan.watermarkEnabled}
          showPromo={demo3ReviewScan.showPromo}
          promoCode={demo3ReviewScan.promoCode}
          isDemo
          brandColor="#0369a1"
          pageAppearance="light"
        />
      );
    }

    case "demo-seller": {
      const MicroLandingView = (await import("@/components/scan/MicroLandingView")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      return (
        <MicroLandingView
          establishmentName={demoSellerName}
          establishmentId="demo-seller"
          qrCodeId="demo-seller"
          industry="OTHER"
          pageModules={demoSellerPageModules}
          moduleOrder={[...demoSellerModuleOrder]}
          moduleIcons={demoSellerModuleIcons}
          moduleTypes={demoSellerModuleTypes}
          moduleLabels={{ menu: "Другие наши товары" }}
          forms={[demoSellerForm]}
          menu={demoSellerMenu}
          businessCard={null}
          wifiConfig={null}
          reviewRouting={parseReviewRouting(null)}
          customPages={demoSellerCustomPages}
          platformUrls={{ yandexMapsUrl: null, twoGisUrl: null, avitoUrl: null }}
          watermarkEnabled={false}
          isDemo
          brandColor="#0d9488"
          pageAppearance="light"
          logoUrl="/demo/seller/logo.svg"
          landingSubtitle="Лампа Лучик Pro: инструкция, гарантия и помощь продавца"
          workingHours={demoSellerWorkingHours}
          siteTemplate="showcase"
          siteCoverUrl="/demo/seller/hero.svg"
          sitePublicUrl="https://app.qrstars.ru/q/demo-seller"
          siteTemplateSwitcher
        />
      );
    }

    case "demo-event":
    case "demo-party": {
      const MicroLandingView = (await import("@/components/scan/MicroLandingView")).default;
      const { parseReviewRouting } = await import("@/lib/review-routing");
      const { getPreset } = await import("@/lib/form-config");
      const { buildEventStarter } = await import("@/lib/setup-starter-event");
      const { DEMO_EVENT_INPUTS } = await import("@/lib/demo-qrcodes");
      const demo = DEMO_EVENT_INPUTS[code as "demo-event" | "demo-party"];
      const starter = buildEventStarter({ ...demo.input });
      const preset = getPreset("event_registration")!;
      const formId = `${code}-registration`;
      const form = {
        id: formId,
        title: preset.title,
        description: "Демо: регистрация никуда не отправится.",
        submitLabel: preset.submitLabel,
        successMessage: preset.successMessage,
        enabled: true,
        fields: preset.fields.map((f, i) => ({
          id: `${formId}-${i}`,
          label: f.label,
          placeholder: f.placeholder ?? null,
          helpText: f.helpText ?? null,
          type: f.type,
          required: f.required,
          options: f.options ?? null,
          order: i,
        })),
      };
      const { serializePageBlocks, parsePageBlocks } = await import("@/lib/page-blocks");
      const customPages = [
        ...starter.pages.map((p) => ({
          id: `${code}-${p.key}`,
          menuItemLabel: p.menuItemLabel,
          title: p.title,
          content: p.content,
          type: p.type as string,
          url: null,
          icon: p.icon,
          enabled: true,
        })),
        ...demo.extraPages.map((p) => ({
          id: `${code}-${p.key}`,
          menuItemLabel: p.menuItemLabel,
          title: p.menuItemLabel,
          content: serializePageBlocks(parsePageBlocks({ blocks: p.blocks })),
          type: "BLOCKS",
          url: null,
          icon: p.icon,
          enabled: true,
        })),
      ];
      return (
        <MicroLandingView
          establishmentName={demo.name}
          establishmentId={code}
          qrCodeId={code}
          industry="OTHER"
          pageModules={{ menu: false, review: false, businessCard: false, wifi: false, tips: false }}
          moduleOrder={[`form-${formId}` as const, ...customPages.map((p) => `custom-${p.id}` as const)]}
          moduleTypes={{ [`form-${formId}`]: { type: "form", instanceId: formId } }}
          forms={[form]}
          menu={null}
          businessCard={null}
          wifiConfig={null}
          reviewRouting={parseReviewRouting(null)}
          customPages={customPages}
          platformUrls={{ yandexMapsUrl: null, twoGisUrl: null, avitoUrl: null }}
          watermarkEnabled={false}
          isDemo
          brandColor={starter.template.brandColor}
          pageAppearance={starter.template.pageAppearance}
          landingSubtitle={starter.subtitle}
          address={demo.input.place}
          siteTemplate={starter.template.siteTemplate}
          siteCoverUrl={demo.cover}
          sitePublicUrl={`https://app.qrstars.ru/q/${code}`}
          siteTemplateSwitcher
        />
      );
    }

    case "demo-tips": {
      const TipsEmployeesView = (await import("@/components/scan/TipsEmployeesView")).default;
      return (
        <TipsEmployeesView
          employees={demoTipsEmployees}
          establishmentName="Кофейня «Бобр»"
          brandColor="#4f46e5"
          pageAppearance="light"
        />
      );
    }

    default:
      return null;
  }
}
