/**
 * Счёт и квитанция с QR (ГОСТ Р 56042-2014, ST00012) — данные, проверки, сумма прописью.
 * Без зависимостей от DOM.
 */

export type PayeeKind = 'selfemployed' | 'ip' | 'company';
export type PayerKind = 'person' | 'company';

export interface Payee {
  kind: PayeeKind;
  name: string;
  inn: string;
  kpp: string;
  address: string;
  acc: string;
  bank: string;
  bic: string;
  corr: string;
  signer: string;
  phone: string;
}

export interface Payer {
  kind: PayerKind;
  name: string;
  inn: string;
  address: string;
}

export interface InvoiceItem {
  name: string;
  qty: number;
  unit: string;
  price: number;
}

export interface Invoice {
  number: string;
  date: string; // YYYY-MM-DD
  payee: Payee;
  payer: Payer;
  items: InvoiceItem[];
  basis: string; // «Основание» / договор
  dueDays: number;
  /** Ставка НДС, % (цены включают НДС). null — без НДС. У самозанятых всегда null. */
  vatRate: number | null;
}

export const VAT_RATES = [5, 7, 10, 22] as const;

/** Популярные банки — подсказка для демо. В боевой версии БИК → банк из справочника ЦБ. */
export const KNOWN_BANKS: Record<string, { bank: string; corr: string }> = {
  '044525225': { bank: 'ПАО Сбербанк', corr: '30101810400000000225' },
  '044525974': { bank: 'АО «ТБанк»', corr: '30101810145250000974' },
  '044525593': { bank: 'АО «Альфа-Банк»', corr: '30101810200000000593' },
  '044525187': { bank: 'Банк ВТБ (ПАО)', corr: '30101810700000000187' },
};

const digits = (s: string) => s.replace(/\D/g, '');

/** Контрольный ключ счёта (положение ЦБ № 579-П): веса 7-1-3 по 23 цифрам. */
function keyOk(s: string): boolean {
  const w = [7, 1, 3];
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += (Number(s[i]) * w[i % 3]) % 10;
  return sum % 10 === 0;
}

export function checkAccount(bic: string, acc: string): boolean {
  const b = digits(bic);
  const a = digits(acc);
  if (b.length !== 9 || a.length !== 20) return false;
  return keyOk(b.slice(-3) + a);
}

export function checkCorr(bic: string, corr: string): boolean {
  const b = digits(bic);
  const c = digits(corr);
  if (b.length !== 9 || c.length !== 20) return false;
  return keyOk('0' + b.slice(4, 6) + c);
}

export function checkInn(inn: string): boolean {
  const s = digits(inn);
  const n = (i: number) => Number(s[i]);
  const ctl = (w: number[]) => (w.reduce((acc, k, i) => acc + k * n(i), 0) % 11) % 10;
  if (s.length === 10) return ctl([2, 4, 10, 3, 5, 9, 4, 6, 8]) === n(9);
  if (s.length === 12) {
    return (
      ctl([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === n(10) && ctl([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === n(11)
    );
  }
  return false;
}

export type FieldErrors = Partial<Record<string, string>>;

export function validatePayee(p: Payee): FieldErrors {
  const e: FieldErrors = {};
  if (!p.name.trim()) e.name = p.kind === 'company' ? 'Название организации' : 'ФИО полностью';
  if (p.inn && !checkInn(p.inn)) e.inn = 'ИНН не сходится по контрольной сумме';
  if (!/^\d{9}$/.test(digits(p.bic))) e.bic = 'БИК — 9 цифр';
  if (!/^\d{20}$/.test(digits(p.acc))) e.acc = 'Счёт — 20 цифр. Номер карты не подойдёт';
  else if (/^\d{9}$/.test(digits(p.bic)) && !checkAccount(p.bic, p.acc))
    e.acc = 'Счёт не подходит к этому БИК — проверьте опечатку';
  if (!p.bank.trim()) e.bank = 'Название банка';
  if (!/^\d{20}$/.test(digits(p.corr))) e.corr = 'Корр. счёт — 20 цифр';
  else if (/^\d{9}$/.test(digits(p.bic)) && !checkCorr(p.bic, p.corr)) e.corr = 'Корр. счёт не подходит к БИК';
  return e;
}

export const itemSum = (it: InvoiceItem) => Math.round(it.qty * it.price * 100) / 100;
export const invoiceTotal = (inv: Invoice) =>
  Math.round(inv.items.reduce((s, it) => s + itemSum(it), 0) * 100) / 100;

export function effectiveVat(inv: Invoice): number | null {
  return inv.payee.kind === 'selfemployed' ? null : inv.vatRate ?? null;
}

/** НДС, выделенный из суммы (цены указаны с НДС). */
export function vatAmount(inv: Invoice): number {
  const r = effectiveVat(inv);
  if (!r) return 0;
  return Math.round(((invoiceTotal(inv) * r) / (100 + r)) * 100) / 100;
}

export function formatRub(n: number): string {
  return n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

export function formatDateLong(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS_GEN[m - 1]} ${y} г.`;
}

/* ---------- Сумма прописью ---------- */

const ONES_M = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const ONES_F = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const TEENS = [
  'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать',
  'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать',
];
const TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
const HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];

export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

function triad(n: number, female: boolean): string[] {
  const out: string[] = [];
  out.push(HUNDREDS[Math.floor(n / 100)]);
  const t = n % 100;
  if (t >= 10 && t < 20) out.push(TEENS[t - 10]);
  else {
    out.push(TENS[Math.floor(t / 10)]);
    out.push((female ? ONES_F : ONES_M)[t % 10]);
  }
  return out.filter(Boolean);
}

const SCALES: { forms: [string, string, string]; female: boolean }[] = [
  { forms: ['', '', ''], female: false },
  { forms: ['тысяча', 'тысячи', 'тысяч'], female: true },
  { forms: ['миллион', 'миллиона', 'миллионов'], female: false },
  { forms: ['миллиард', 'миллиарда', 'миллиардов'], female: false },
];

export function intToWords(n: number): string {
  if (n === 0) return 'ноль';
  const parts: string[] = [];
  let i = 0;
  while (n > 0 && i < SCALES.length) {
    const t = n % 1000;
    if (t) {
      const words = triad(t, SCALES[i].female);
      if (i > 0) words.push(plural(t, SCALES[i].forms));
      parts.unshift(words.join(' '));
    }
    n = Math.floor(n / 1000);
    i++;
  }
  return parts.join(' ');
}

export function amountInWords(sum: number): string {
  const rub = Math.floor(sum);
  const kop = Math.round((sum - rub) * 100);
  const w = intToWords(rub);
  const cap = w.charAt(0).toUpperCase() + w.slice(1);
  return `${cap} ${plural(rub, ['рубль', 'рубля', 'рублей'])} ${String(kop).padStart(2, '0')} ${plural(kop, ['копейка', 'копейки', 'копеек'])}`;
}

/* ---------- Строка QR (ST00012) ---------- */

const gostField = (v: string, max: number) => v.replace(/[|\r\n\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export interface PaymentQrInput {
  payee: Payee;
  sum?: number;
  purpose: string;
  payerName?: string;
}

export function buildPaymentQr({ payee, sum, purpose, payerName }: PaymentQrInput): string {
  const f = [
    'ST00012',
    `Name=${gostField(payee.name, 160)}`,
    `PersonalAcc=${digits(payee.acc)}`,
    `BankName=${gostField(payee.bank, 45)}`,
    `BIC=${digits(payee.bic)}`,
    `CorrespAcc=${digits(payee.corr)}`,
  ];
  if (payee.inn) f.push(`PayeeINN=${digits(payee.inn)}`);
  if (payee.kind === 'company' && payee.kpp) f.push(`KPP=${digits(payee.kpp)}`);
  if (sum && sum > 0) f.push(`Sum=${Math.round(sum * 100)}`);
  if (purpose) f.push(`Purpose=${gostField(purpose, 210)}`);
  if (payerName) {
    const [last, first, middle] = payerName.trim().split(/\s+/);
    if (last) f.push(`LastName=${gostField(last, 60)}`);
    if (first) f.push(`FirstName=${gostField(first, 60)}`);
    if (middle) f.push(`MiddleName=${gostField(middle, 60)}`);
  }
  return f.join('|');
}

export function invoicePurpose(inv: Invoice): string {
  const r = effectiveVat(inv);
  const vat = r ? `В т.ч. НДС ${r}% - ${formatRub(vatAmount(inv))} руб.` : 'Без НДС';
  return `Оплата по счёту № ${inv.number} от ${formatDateLong(inv.date).replace(' г.', '')}. ${vat}`;
}

/* ---------- Квитанции по списку ---------- */

export interface ReceiptRow {
  name: string;
  sum: number;
}

/**
 * «Иванов Пётр; 1500», «Иванов Пётр 1500 ₽» или просто «Иванов Пётр».
 * Голое число в конце суммой не считаем: «уч. 12» — номер участка, а не 12 ₽.
 */
export function parseReceiptList(text: string, defaultSum: number): ReceiptRow[] {
  const NUM = '(\\d[\\d\\s]*(?:[.,]\\d{1,2})?)';
  const bySep = new RegExp(`^(.*?)\\s*[;\\t]\\s*${NUM}\\s*(?:₽|р\\.?|руб\\.?)?$`, 'i');
  const byCurrency = new RegExp(`^(.*?)\\s+${NUM}\\s*(?:₽|р\\.|руб\\.?)$`, 'i');
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(bySep) ?? line.match(byCurrency);
      if (m && m[1].trim()) return { name: m[1].replace(/\s+/g, ' ').trim(), sum: Number(m[2].replace(/\s/g, '').replace(',', '.')) };
      return { name: line, sum: defaultSum };
    });
}

export function fillTemplate(tpl: string, row: ReceiptRow, period: string): string {
  return tpl.replace(/\{ФИО\}/gi, row.name).replace(/\{период\}/gi, period);
}
