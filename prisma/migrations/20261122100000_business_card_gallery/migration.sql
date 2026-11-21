-- Фото работ на QR-визитке: [{ url, caption? }].
ALTER TABLE "BusinessCard" ADD COLUMN "gallery" JSONB NOT NULL DEFAULT '[]';
