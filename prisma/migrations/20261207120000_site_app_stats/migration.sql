-- Приложение на телефоне (PWA) для короткого адреса: показы предложения, установки и запуски со значка.
ALTER TABLE "SiteVisitStat" ADD COLUMN "appPromptShown" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SiteVisitStat" ADD COLUMN "appInstalls" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SiteVisitStat" ADD COLUMN "appLaunches" INTEGER NOT NULL DEFAULT 0;
