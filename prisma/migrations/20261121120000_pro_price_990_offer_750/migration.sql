-- PRO снова 990 ₽ за год (H-013). Действующие неиспользованные коды из письма pro_offer_d14
-- («990 ₽ вместо 1 490 ₽») сравнялись бы с каталогом — переводим их на новую цену письма: 750 ₽ вместо 990 ₽.
UPDATE "SubscriptionIntroOffer"
SET "amountRub" = 750, "listAmountRub" = 990
WHERE "campaignKey" = 'pro_offer_d14'
  AND "usedAt" IS NULL
  AND "expiresAt" > NOW();
