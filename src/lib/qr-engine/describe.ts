/** Что лежит в распознанном QR-коде: понятное название, поля и подсказки для сканера на лендинге. */
import { classifyPayLink, detectMapsPlatform, parseGostPayment } from './payload';

export type QrContentKind =
  | 'url' | 'sbp' | 'pay' | 'wifi' | 'contact' | 'phone' | 'sms' | 'email'
  | 'geo' | 'event' | 'receipt' | 'otp' | 'app' | 'text';

export interface QrContentRow {
  label: string;
  value: string;
}

export interface QrContent {
  kind: QrContentKind;
  title: string;
  rows: QrContentRow[];
  /** Адрес, который можно открыть кнопкой. Только http(s), tel, mailto, sms. */
  href?: string;
  hrefLabel?: string;
  /** Адрес, у которого имеет смысл смотреть цепочку редиректов. */
  traceUrl?: string;
  /** Ссылка может быть одноразовой — сами её не открываем, только по кнопке. */
  traceOnClick?: boolean;
  /** На что обратить внимание. */
  notes: string[];
}

/** Делит по разделителю, не трогая экранированные `\;`. */
function splitEscaped(s: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) cur += s[i] + s[++i];
    else if (s[i] === sep) {
      out.push(cur);
      cur = '';
    } else cur += s[i];
  }
  out.push(cur);
  return out;
}

const unescapeField = (s: string) => s.replace(/\\([nN])/g, '\n').replace(/\\(.)/g, '$1').trim();

function row(rows: QrContentRow[], label: string, value: string | undefined | null) {
  const v = value?.trim();
  if (v) rows.push({ label, value: v });
}

/** `S:cafe;T:WPA;P:123;;` → { S, T, P }. */
function keyedFields(body: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const part of splitEscaped(body, ';')) {
    const i = part.indexOf(':');
    if (i > 0) map[part.slice(0, i).trim().toUpperCase()] ??= unescapeField(part.slice(i + 1));
  }
  return map;
}

const VCARD_LABELS: Record<string, string> = {
  ORG: 'Компания', TITLE: 'Должность', TEL: 'Телефон', EMAIL: 'Email', URL: 'Сайт', ADR: 'Адрес', NOTE: 'Заметка',
};

/** Строки vCard / iCalendar: перенос со следующей строки с пробелом — продолжение значения. */
function contentLines(s: string): Array<{ name: string; value: string }> {
  return s
    .replace(/\r?\n[ \t]/g, '')
    .split(/\r?\n/)
    .flatMap((line) => {
      const i = line.indexOf(':');
      if (i < 1) return [];
      const name = line.slice(0, i).split(';')[0].replace(/^.*\./, '').toUpperCase();
      return [{ name, value: line.slice(i + 1) }];
    });
}

function describeVcard(s: string): QrContent {
  const rows: QrContentRow[] = [];
  const lines = contentLines(s);
  const fn = lines.find((l) => l.name === 'FN')?.value;
  const n = lines.find((l) => l.name === 'N')?.value;
  const joined = n ? splitEscaped(n, ';').slice(0, 3).map(unescapeField).filter(Boolean).join(' ') : '';
  row(rows, 'Имя', fn ? unescapeField(fn) : joined);
  for (const { name, value } of lines) {
    if (!VCARD_LABELS[name]) continue;
    row(rows, VCARD_LABELS[name], splitEscaped(value, ';').map(unescapeField).filter(Boolean).join(', '));
  }
  return { kind: 'contact', title: 'Контакт (визитка vCard)', rows, notes: [] };
}

/** `20261224T193000Z` → `24.12.2026 19:30`. */
function humanDate(raw: string): string {
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?\d*(Z)?/);
  if (!m) return raw;
  return `${m[3]}.${m[2]}.${m[1]}${m[4] ? ` ${m[4]}:${m[5]}${m[6] ? ' UTC' : ''}` : ''}`;
}

const RECEIPT_OPS: Record<string, string> = { '1': 'Приход (покупка)', '2': 'Возврат прихода', '3': 'Расход', '4': 'Возврат расхода' };

/** QR кассового чека РФ: `t=…&s=…&fn=…&i=…&fp=…&n=…`. */
function describeReceipt(s: string): QrContent | null {
  if (!/^[a-z]+=[^&\s]*(&[a-z]+=[^&\s]*)+$/i.test(s)) return null;
  const p = new URLSearchParams(s);
  if (!p.get('fn') || !p.get('fp') || !p.get('s')) return null;
  const rows: QrContentRow[] = [];
  row(rows, 'Дата', humanDate(p.get('t') ?? ''));
  row(rows, 'Сумма', `${p.get('s')} ₽`);
  row(rows, 'Операция', RECEIPT_OPS[p.get('n') ?? '']);
  row(rows, 'ФН', p.get('fn'));
  row(rows, 'ФД', p.get('i'));
  row(rows, 'ФПД', p.get('fp'));
  return {
    kind: 'receipt',
    title: 'Кассовый чек',
    rows,
    notes: ['Списка покупок в самом коде нет. Проверить чек по этим данным можно в приложении ФНС «Проверка чеков».'],
  };
}

const SHORTENERS =
  /^(clck\.ru|vk\.cc|goo\.su|bit\.ly|tinyurl\.com|t\.co|is\.gd|cutt\.ly|u\.to|qrco\.de|qr\.link|me-qr\.com|qrcc\.ru|l\.ead\.me|rebrand\.ly|ow\.ly|shorturl\.at|goo\.gl|tiny\.cc|surl\.li)$/i;

/** Ссылка на вход, подтверждение, приглашение: открыв её за человека, можно её «потратить». */
const ONE_TIME_RE = /(^|[/_.-])(login|signin|auth|oauth|verify|confirm|activate|reset|invite|magic)([/_.-]|$)/i;
const SECRET_PARAM_RE = /^(token|access_token|auth|auth_?key|code|otp|key|secret|sig|signature|password|pass|ticket|session|hash)$/i;

function looksOneTime(url: URL): boolean {
  return ONE_TIME_RE.test(url.pathname) || [...url.searchParams.keys()].some((k) => SECRET_PARAM_RE.test(k));
}

/** `xn--…` → кириллица не раскрываем: показываем как есть и предупреждаем. */
function urlNotes(url: URL): string[] {
  const notes: string[] = [];
  const host = url.hostname;
  if (url.username || url.password) {
    notes.push(`В адресе есть символ @: настоящий сайт — ${host}, а текст до @ может вводить в заблуждение.`);
  }
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) notes.push('Вместо имени сайта — IP-адрес. У обычных сайтов так не бывает.');
  if (/(^|\.)xn--/i.test(host)) {
    notes.push('В имени сайта есть нелатинские буквы. Для .рф это нормально, но так же подделывают и известные адреса — сверьте имя.');
  }
  if (/\.(apk|exe|msi|dmg|scr|bat)$/i.test(url.pathname)) notes.push('Ссылка ведёт на установочный файл. Не запускайте его, если не ждали.');
  if (SHORTENERS.test(host.replace(/^www\./, ''))) notes.push('Это короткая ссылка: настоящий адрес виден только после перехода.');
  if (url.protocol === 'http:') notes.push('Адрес начинается с http:// — соединение не защищено, не вводите там пароли и данные карты.');
  return notes;
}

function urlTitle(url: URL): string {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 't.me' || host === 'telegram.me') return 'Ссылка на Telegram';
  if (host === 'wa.me' || host === 'api.whatsapp.com') return 'Чат в WhatsApp';
  if (host === 'max.ru') return 'Ссылка на MAX';
  if (host === 'vk.com' || host === 'vk.ru') return 'Ссылка на ВКонтакте';
  const maps = detectMapsPlatform(url);
  if (maps) return maps === 'yandex' ? 'Ссылка на Яндекс Карты' : 'Ссылка на 2ГИС';
  return 'Ссылка на сайт';
}

function describeUrl(raw: string): QrContent | null {
  if (/\s/.test(raw)) return null;
  let candidate = raw;
  if (!/^https?:\/\//i.test(raw)) {
    // `qrstars.ru/menu` без протокола. Email и «слово.слово» с пробелами сюда не попадают.
    if (!/^(www\.)?[\p{L}\d-]+(\.[\p{L}\d-]+)*\.(ru|рф|com|net|org|su|me|cc|io|app|info|by|kz|online|site|shop|store|pro)([/?#].*)?$/iu.test(raw)) {
      return null;
    }
    candidate = `https://${raw}`;
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  const pay = classifyPayLink(url);
  if (pay.startsWith('sbp')) {
    const rows: QrContentRow[] = [];
    const sum = url.searchParams.get('sum');
    row(rows, 'Тип', pay === 'sbp-onetime' ? 'Одноразовый' : pay === 'sbp-subscription' ? 'Привязка счёта (подписка)' : 'Многоразовый');
    if (sum && /^\d+$/.test(sum)) row(rows, 'Сумма', `${(Number(sum) / 100).toLocaleString('ru-RU')} ₽`);
    return {
      kind: 'sbp',
      title: 'Оплата по СБП',
      rows,
      href: url.href,
      hrefLabel: 'Открыть страницу оплаты',
      notes: ['Имя получателя в самом коде не записано — его покажет банк. Проверьте получателя и сумму до подтверждения.'],
    };
  }
  return {
    kind: 'url',
    title: urlTitle(url),
    rows: [],
    href: url.href,
    hrefLabel: 'Открыть ссылку',
    traceUrl: url.href,
    traceOnClick: pay === 'bank' || looksOneTime(url),
    notes: urlNotes(url),
  };
}

export function describeQrContent(data: string): QrContent {
  const s = data.trim();
  const rows: QrContentRow[] = [];

  const gost = parseGostPayment(s);
  if (gost) {
    row(rows, 'Получатель', gost['input-pay-name']);
    row(rows, 'Сумма', gost['input-pay-sum'] ? `${gost['input-pay-sum']} ₽` : '');
    row(rows, 'Назначение', gost['input-pay-purpose']);
    row(rows, 'Счёт', gost['input-pay-acc']);
    row(rows, 'Банк', gost['input-pay-bank']);
    row(rows, 'БИК', gost['input-pay-bic']);
    row(rows, 'Корр. счёт', gost['input-pay-corr']);
    row(rows, 'ИНН', gost['input-pay-inn']);
    return {
      kind: 'pay',
      title: 'Реквизиты для оплаты (квитанция)',
      rows,
      notes: ['Оплатить можно в приложении банка: «Оплата по QR» → «Загрузить из галереи». Сверьте получателя и ИНН.'],
    };
  }

  if (/^WIFI:/i.test(s)) {
    const f = keyedFields(s.slice(5));
    const enc = (f.T ?? '').toLowerCase();
    row(rows, 'Сеть', f.S);
    row(rows, 'Пароль', f.P || (enc === 'nopass' || !enc ? 'без пароля' : ''));
    row(rows, 'Защита', enc === 'nopass' || !enc ? 'открытая сеть' : (f.T ?? '').toUpperCase());
    if (f.H?.toLowerCase() === 'true') row(rows, 'Скрытая сеть', 'да');
    return { kind: 'wifi', title: 'Доступ к Wi‑Fi', rows, notes: [] };
  }

  if (/^BEGIN:VCARD/i.test(s)) return describeVcard(s);
  if (/^MECARD:/i.test(s)) {
    const f = keyedFields(s.slice(7));
    row(rows, 'Имя', f.N?.replace(',', ' '));
    row(rows, 'Компания', f.ORG);
    row(rows, 'Телефон', f.TEL);
    row(rows, 'Email', f.EMAIL);
    row(rows, 'Сайт', f.URL);
    row(rows, 'Адрес', f.ADR);
    return { kind: 'contact', title: 'Контакт (визитка)', rows, notes: [] };
  }

  if (/^BEGIN:(VEVENT|VCALENDAR)/i.test(s)) {
    const get = (name: string) => contentLines(s).find((l) => l.name === name)?.value;
    row(rows, 'Событие', unescapeField(get('SUMMARY') ?? ''));
    row(rows, 'Начало', humanDate(get('DTSTART') ?? ''));
    row(rows, 'Конец', humanDate(get('DTEND') ?? ''));
    row(rows, 'Место', unescapeField(get('LOCATION') ?? ''));
    row(rows, 'Описание', unescapeField(get('DESCRIPTION') ?? ''));
    return { kind: 'event', title: 'Событие в календарь', rows, notes: [] };
  }

  if (/^tel:/i.test(s)) {
    const phone = s.slice(4);
    row(rows, 'Номер', phone);
    return { kind: 'phone', title: 'Номер телефона', rows, href: `tel:${phone.replace(/[^\d+*#]/g, '')}`, hrefLabel: 'Позвонить', notes: [] };
  }

  const sms = s.match(/^(?:smsto|sms):([^:?]*)(?:[:?](?:body=)?([\s\S]*))?$/i);
  if (sms) {
    row(rows, 'Кому', sms[1]);
    row(rows, 'Текст', safeDecode(sms[2] ?? ''));
    return {
      kind: 'sms', title: 'Готовое SMS', rows, href: `sms:${sms[1].replace(/[^\d+]/g, '')}`, hrefLabel: 'Написать SMS',
      notes: ['Перед отправкой проверьте номер: сообщения на короткие номера бывают платными.'],
    };
  }

  if (/^mailto:/i.test(s)) {
    const [addr, query = ''] = s.slice(7).split('?');
    const p = new URLSearchParams(query);
    row(rows, 'Кому', safeDecode(addr));
    row(rows, 'Тема', p.get('subject'));
    row(rows, 'Текст', p.get('body'));
    return { kind: 'email', title: 'Письмо на email', rows, href: s, hrefLabel: 'Написать письмо', notes: [] };
  }

  const geo = s.match(/^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
  if (geo) {
    row(rows, 'Широта', geo[1]);
    row(rows, 'Долгота', geo[2]);
    return {
      kind: 'geo', title: 'Точка на карте', rows, notes: [],
      href: `https://yandex.ru/maps/?pt=${geo[2]},${geo[1]}&z=16`, hrefLabel: 'Открыть в Яндекс Картах',
    };
  }

  if (/^otpauth(-migration)?:/i.test(s)) {
    return {
      kind: 'otp', title: 'Ключ для кодов входа (2FA)', rows,
      notes: ['Внутри — секрет для приложения-аутентификатора. Никому его не пересылайте: с ним можно получать ваши коды входа.'],
    };
  }

  const receipt = describeReceipt(s);
  if (receipt) return receipt;

  const link = describeUrl(s);
  if (link) return link;

  const scheme = s.match(/^([a-z][a-z\d+.-]{1,30}):\S+$/i)?.[1];
  if (scheme) {
    const bad = /^(javascript|data|vbscript|file)$/i.test(scheme);
    return {
      kind: bad ? 'text' : 'app',
      title: bad ? 'Код вместо ссылки' : 'Ссылка для приложения',
      rows,
      notes: [bad
        ? 'Это не адрес сайта, а команда для браузера. Не вставляйте её в адресную строку.'
        : `Адрес начинается с «${scheme}:» — его откроет только приложение на телефоне, браузер на компьютере не сможет.`],
    };
  }
  return { kind: 'text', title: 'Обычный текст', rows, notes: [] };
}

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}
