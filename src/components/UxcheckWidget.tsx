import Script from "next/script";

/**
 * Виджет замечаний UXCheck (кнопка «Есть замечание?» со снимком экрана).
 * Только кабинет, вход и регистрация — не в корневом layout: на гостевых страницах
 * (`/q/`, микросайты клиентов) снимок захватил бы телефоны и тексты жалоб гостей.
 * Замечания — в кабинете UXCheck: /app/site/qrstars.ru/widget.
 */
export default function UxcheckWidget() {
  return (
    <Script
      id="uxcheck-widget"
      src="https://uxcheck.ru/widget/v1.js"
      data-key="fw_kfpV-5bsKSC0T9w6"
      strategy="afterInteractive"
    />
  );
}
