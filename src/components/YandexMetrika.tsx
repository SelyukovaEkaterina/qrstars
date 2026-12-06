import Script from "next/script";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { isAnalyticsDisabled } from "@/lib/analytics-exclusion";
import { buildMetrikaInitScript, isValidMetrikaCounterId } from "@/lib/metrika-init-script";
import YandexMetrikaTracker from "./YandexMetrikaTracker";

const METRIKA_ID = process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID ?? "109307713";

export default async function YandexMetrika() {
  if (!isValidMetrikaCounterId(METRIKA_ID)) return null;

  const cookieStore = await cookies();
  if (isAnalyticsDisabled(cookieStore)) return null;

  return (
    <>
      <Script id="yandex-metrika" strategy="afterInteractive">
        {buildMetrikaInitScript(METRIKA_ID)}
      </Script>
      <noscript>
        <div>
          <img
            src={`https://mc.yandex.ru/watch/${METRIKA_ID}`}
            style={{ position: "absolute", left: "-9999px" }}
            alt=""
          />
        </div>
      </noscript>
      <Suspense fallback={null}>
        <YandexMetrikaTracker />
      </Suspense>
    </>
  );
}
