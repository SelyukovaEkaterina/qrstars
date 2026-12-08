-- Приложение на телефоне (PWA): включает владелец, по умолчанию выключено.
ALTER TABLE "Establishment" ADD COLUMN "siteAppEnabled" BOOLEAN NOT NULL DEFAULT false;
