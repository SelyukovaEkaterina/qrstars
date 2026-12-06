/**
 * Текст инлайн-скрипта счётчика Яндекс Метрики QrStars (корневой layout кабинета).
 *
 * Важно: это шаблонная строка, и обратные слеши в ней обрабатываются как escape-последовательности
 * (`\/` превращается в `/`). Регулярка `/^\/(q|…)\//` так ушла в HTML битой, браузер падал
 * с ReferenceError ещё до `ym(…, 'init')`, и с 2026-11-11 по 2026-12-06 счётчик в кабинете
 * не работал. Поэтому здесь нет ни регулярок, ни обратных слешей; `metrika-init-script.test.ts`
 * выполняет скрипт и проверяет, что `init` вызывается.
 *
 * Вебвизор — только в кабинете: на гостевых страницах (скан, микросайт на поддомене, активация)
 * гость вводит телефон и текст жалобы.
 */
export const METRIKA_GUEST_PATH_PREFIXES = ["q", "scan", "a", "activate"] as const;

export function isValidMetrikaCounterId(counterId: string | number | null | undefined): boolean {
  return counterId != null && /^\d{1,12}$/.test(String(counterId));
}

/** Вызывать только с id, прошедшим `isValidMetrikaCounterId`. */
export function buildMetrikaInitScript(counterId: string | number): string {
  const id = String(counterId);
  const guestPrefixes = JSON.stringify(METRIKA_GUEST_PATH_PREFIXES);
  return `
(function(m,e,t,r,i,k,a){
  m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
  m[i].l=1*new Date();
  for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
  k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
})(window, document,'script','https://mc.yandex.ru/metrika/tag.js?id=${id}', 'ym');
var ymGuestPage = location.hostname !== 'app.qrstars.ru' && location.hostname !== 'localhost'
  || ${guestPrefixes}.indexOf(location.pathname.split('/')[1]) !== -1;
ym(${id}, 'init', {webvisor:!ymGuestPage, clickmap:true, ecommerce:"dataLayer", accurateTrackBounce:true, trackLinks:true});
`;
}
