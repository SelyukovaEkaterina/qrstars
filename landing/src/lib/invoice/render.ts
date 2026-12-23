/**
 * Отрисовка счёта A4, карточки «для мессенджера» и листа квитанций на canvas.
 * Все координаты — в миллиметрах, масштаб задаёт pxPerMm.
 */
import {
  amountInWords,
  effectiveVat,
  formatDateLong,
  formatRub,
  invoicePurpose,
  invoiceTotal,
  itemSum,
  plural,
  vatAmount,
  type Invoice,
  type Payee,
} from './model';

export interface QrMatrix {
  size: number;
  get(x: number, y: number): boolean;
}

export interface Extras {
  signature?: HTMLImageElement | null;
  stamp?: HTMLImageElement | null;
  watermark?: boolean;
}

const INK = '#111827';
const MUTED = '#6b7280';
const LINE = '#111827';
const FONT = '"Inter", "Helvetica Neue", Arial, sans-serif';

export const A4 = { w: 210, h: 297 };

class Pen {
  constructor(
    public ctx: CanvasRenderingContext2D,
    public k: number,
  ) {}
  font(sizePt: number, weight = 400) {
    // 1 pt = 0.3528 мм
    this.ctx.font = `${weight} ${sizePt * 0.3528 * this.k}px ${FONT}`;
  }
  text(s: string, x: number, y: number, align: CanvasTextAlign = 'left', color = INK) {
    this.ctx.fillStyle = color;
    this.ctx.textAlign = align;
    this.ctx.textBaseline = 'alphabetic';
    this.ctx.fillText(s, x * this.k, y * this.k);
  }
  width(s: string) {
    return this.ctx.measureText(s).width / this.k;
  }
  wrap(s: string, maxW: number): string[] {
    const words = s.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (this.width(t) <= maxW || !cur) cur = t;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  /** Текст с переносом, возвращает y следующей строки. */
  para(s: string, x: number, y: number, maxW: number, lh: number, color = INK): number {
    for (const l of this.wrap(s, maxW)) {
      this.text(l, x, y, 'left', color);
      y += lh;
    }
    return y;
  }
  rect(x: number, y: number, w: number, h: number, lw = 0.25, color = LINE) {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = lw * this.k;
    this.ctx.strokeRect(x * this.k, y * this.k, w * this.k, h * this.k);
  }
  fill(x: number, y: number, w: number, h: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x * this.k, y * this.k, w * this.k, h * this.k);
  }
  line(x1: number, y1: number, x2: number, y2: number, lw = 0.25, color = LINE, dash: number[] = []) {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = lw * this.k;
    this.ctx.setLineDash(dash.map((d) => d * this.k));
    this.ctx.beginPath();
    this.ctx.moveTo(x1 * this.k, y1 * this.k);
    this.ctx.lineTo(x2 * this.k, y2 * this.k);
    this.ctx.stroke();
    this.ctx.setLineDash([]);
  }
  qr(m: QrMatrix, x: number, y: number, size: number, color = '#000') {
    const quiet = 0; // поле рисует вызывающий
    const cell = size / (m.size + quiet * 2);
    this.ctx.fillStyle = color;
    for (let r = 0; r < m.size; r++)
      for (let c = 0; c < m.size; c++)
        if (m.get(c, r)) {
          // небольшой нахлёст, чтобы не было волосяных щелей между модулями
          const px = Math.floor((x + c * cell) * this.k);
          const py = Math.floor((y + r * cell) * this.k);
          const pw = Math.ceil((x + (c + 1) * cell) * this.k) - px;
          const ph = Math.ceil((y + (r + 1) * cell) * this.k) - py;
          this.ctx.fillRect(px, py, pw, ph);
        }
  }
  image(img: HTMLImageElement, x: number, y: number, maxW: number, maxH: number, alpha = 1) {
    const r = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = img.naturalWidth * r;
    const h = img.naturalHeight * r;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(img, (x + (maxW - w) / 2) * this.k, (y + (maxH - h) / 2) * this.k, w * this.k, h * this.k);
    this.ctx.globalAlpha = 1;
  }
}

function prepare(canvas: HTMLCanvasElement, wMm: number, hMm: number, k: number) {
  canvas.width = Math.round(wMm * k);
  canvas.height = Math.round(hMm * k);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return new Pen(ctx, k);
}

function payeeTitle(p: Payee): string {
  if (p.kind === 'ip') return p.name.startsWith('ИП') ? p.name : `ИП ${p.name}`;
  return p.name;
}

function payeeLine(p: Payee): string {
  const parts = [payeeTitle(p) || '—'];
  if (p.inn) parts.push(`ИНН ${p.inn}`);
  if (p.kind === 'company' && p.kpp) parts.push(`КПП ${p.kpp}`);
  if (p.address) parts.push(p.address);
  if (p.phone) parts.push(`тел. ${p.phone}`);
  return parts.join(', ');
}

/* ================= Счёт A4 ================= */

export function renderInvoice(canvas: HTMLCanvasElement, inv: Invoice, qr: QrMatrix | null, k: number, ex: Extras = {}) {
  const p = prepare(canvas, A4.w, A4.h, k);
  const L = 15;
  const R = A4.w - 15;
  const W = R - L;
  const { payee, payer } = inv;

  // --- Банковский блок (классическая шапка счёта) ---
  let y = 15;
  const c1 = L + W * 0.58;
  const c2 = c1 + 18;
  const rowH = 6.5;
  p.font(8.5);
  // Банк получателя
  const h1 = rowH * 2 + 1;
  const h2 = rowH * 2 + 5;
  p.rect(L, y, W, h1);
  p.rect(L, y + h1, W, h2);
  p.line(c1, y, c1, y + h1 + h2);
  p.line(c2, y, c2, y + h1 + h2);
  p.text(payee.bank || '—', L + 1.5, y + 4.5);
  p.font(7.5);
  p.text('Банк получателя', L + 1.5, y + h1 - 1.5, 'left', MUTED);
  p.font(8.5);
  p.text('БИК', c1 + 1.5, y + 4.5);
  p.text(payee.bic || '', c2 + 1.5, y + 4.5);
  p.line(c1, y + rowH, R, y + rowH);
  p.text('Сч. №', c1 + 1.5, y + rowH + 4.5);
  p.text(payee.corr || '', c2 + 1.5, y + rowH + 4.5);
  y += h1;
  // ИНН / КПП / счёт / получатель
  const half = L + (c1 - L) / 2;
  p.line(L, y + rowH, c1, y + rowH);
  p.line(half, y, half, y + rowH);
  p.text(`ИНН ${payee.inn || ''}`, L + 1.5, y + 4.5);
  p.text(payee.kind === 'company' ? `КПП ${payee.kpp || ''}` : 'КПП —', half + 1.5, y + 4.5);
  p.text('Сч. №', c1 + 1.5, y + 4.5);
  p.text(payee.acc || '', c2 + 1.5, y + 4.5);
  p.font(9, 600);
  p.text(payeeTitle(payee) || '—', L + 1.5, y + rowH + 4.6);
  p.font(7.5);
  p.text('Получатель', L + 1.5, y + h2 - 1.5, 'left', MUTED);
  p.font(8.5);
  y += h2;

  // --- QR справа от заголовка ---
  const qrSize = 34;
  const qrX = R - qrSize;
  const titleY = y + 13;
  if (qr) {
    p.qr(qr, qrX, y + 5, qrSize);
    p.font(7.2, 600);
    p.text('Оплата по QR-коду', qrX + qrSize / 2, y + 5 + qrSize + 3.6, 'center');
    p.font(6.6);
    p.text('в приложении любого банка', qrX + qrSize / 2, y + 5 + qrSize + 6.6, 'center', MUTED);
  }

  // --- Заголовок ---
  p.font(15, 700);
  const titleW = W - (qr ? qrSize + 6 : 0);
  let ty = titleY;
  for (const l of p.wrap(`Счёт на оплату № ${inv.number || '—'} от ${formatDateLong(inv.date)}`, titleW)) {
    p.text(l, L, ty);
    ty += 7;
  }
  p.line(L, ty - 3, L + titleW, ty - 3, 0.6);
  y = ty + 3;

  // --- Стороны ---
  p.font(9);
  const labelW = 27;
  const textW = titleW - labelW;
  p.text(payee.kind === 'company' ? 'Поставщик:' : 'Исполнитель:', L, y, 'left', MUTED);
  y = p.para(payeeLine(payee), L + labelW, y, textW, 4.4);
  y += 2;
  const payerLabel = payer.kind === 'company' ? 'Покупатель:' : 'Заказчик:';
  p.text(payerLabel, L, y, 'left', MUTED);
  const payerParts = [payer.name || '—'];
  if (payer.inn) payerParts.push(`ИНН ${payer.inn}`);
  if (payer.address) payerParts.push(payer.address);
  y = p.para(payerParts.join(', '), L + labelW, y, textW, 4.4);
  if (inv.basis) {
    y += 2;
    p.text('Основание:', L, y, 'left', MUTED);
    y = p.para(inv.basis, L + labelW, y, textW, 4.4);
  }
  y = Math.max(y + 4, qr ? titleY + qrSize + 6 : 0);

  // --- Таблица позиций ---
  const cols = [
    { t: '№', w: 9, a: 'center' as const },
    { t: 'Товары (работы, услуги)', w: 0, a: 'left' as const },
    { t: 'Кол-во', w: 18, a: 'right' as const },
    { t: 'Ед.', w: 13, a: 'center' as const },
    { t: 'Цена', w: 26, a: 'right' as const },
    { t: 'Сумма', w: 28, a: 'right' as const },
  ];
  cols[1].w = W - cols.reduce((s, c) => s + c.w, 0);
  const xs: number[] = [];
  let cx = L;
  for (const c of cols) {
    xs.push(cx);
    cx += c.w;
  }
  const cellX = (i: number) =>
    cols[i].a === 'left' ? xs[i] + 1.5 : cols[i].a === 'right' ? xs[i] + cols[i].w - 1.5 : xs[i] + cols[i].w / 2;

  p.fill(L, y, W, 7, '#f3f4f6');
  p.font(8.5, 600);
  cols.forEach((c, i) => p.text(c.t, cellX(i), y + 4.8, c.a));
  const tableTop = y;
  y += 7;
  p.font(9);
  const items = inv.items.filter((it) => it.name.trim() || it.price);
  items.forEach((it, idx) => {
    const lines = p.wrap(it.name || '—', cols[1].w - 3);
    const h = Math.max(7, lines.length * 4.2 + 2.8);
    p.line(L, y, R, y, 0.2);
    p.text(String(idx + 1), cellX(0), y + 4.8, 'center');
    lines.forEach((l, li) => p.text(l, cellX(1), y + 4.8 + li * 4.2));
    p.text(String(it.qty).replace('.', ','), cellX(2), y + 4.8, 'right');
    p.text(it.unit || 'шт', cellX(3), y + 4.8, 'center');
    p.text(formatRub(it.price), cellX(4), y + 4.8, 'right');
    p.text(formatRub(itemSum(it)), cellX(5), y + 4.8, 'right');
    y += h;
  });
  p.rect(L, tableTop, W, y - tableTop, 0.4);
  for (let i = 1; i < xs.length; i++) p.line(xs[i], tableTop, xs[i], y, 0.2);

  // --- Итоги ---
  const total = invoiceTotal(inv);
  y += 6;
  p.font(9.5, 600);
  const totals: [string, string][] = [
    ['Итого:', formatRub(total)],
    effectiveVat(inv) ? [`В том числе НДС ${effectiveVat(inv)}%:`, formatRub(vatAmount(inv))] : ['Без налога (НДС):', '—'],
    ['Всего к оплате:', formatRub(total)],
  ];
  for (const [a, b] of totals) {
    p.text(a, R - 32, y, 'right');
    p.text(b, R - 1.5, y, 'right');
    y += 5;
  }
  y += 2;
  p.font(9);
  p.text(
    `Всего наименований ${items.length}, на сумму ${formatRub(total)} руб.`,
    L,
    y,
  );
  y += 5;
  p.font(9.5, 700);
  y = p.para(amountInWords(total), L, y, W, 4.8);
  y += 2;

  p.font(8.5);
  const due = inv.dueDays > 0 ? `Оплатить в течение ${inv.dueDays} ${plural(inv.dueDays, ['дня', 'дней', 'дней'])}. ` : '';
  const note =
    payee.kind === 'selfemployed'
      ? `${due}Исполнитель применяет налог на профессиональный доход (самозанятый). Чек будет сформирован в приложении «Мой налог» после оплаты.`
      : `${due}В назначении платежа укажите номер счёта.`;
  y = p.para(note, L, y, W, 4.2, MUTED);
  p.line(L, y + 1, R, y + 1, 0.6);
  y += 14;

  // --- Подпись и печать ---
  const signLabel = payee.kind === 'company' ? 'Руководитель' : 'Исполнитель';
  p.font(9.5, 600);
  p.text(signLabel, L, y);
  const lineX = L + 32;
  const lineW = 50;
  p.line(lineX, y + 0.8, lineX + lineW, y + 0.8, 0.25);
  p.font(9);
  const signer = payee.signer || (payee.kind !== 'company' ? shortName(payee.name.replace(/^ИП\s+/, '')) : '');
  p.text(signer, lineX + lineW + 4, y);
  if (ex.stamp) p.image(ex.stamp, lineX + lineW - 12, y - 22, 38, 38, 0.92);
  if (ex.signature) p.image(ex.signature, lineX + 2, y - 15, lineW - 4, 17);

  // --- Подвал ---
  if (ex.watermark !== false) {
    p.font(7);
    p.text('Счёт с QR-кодом сделан бесплатно на qrstars.ru', A4.w / 2, A4.h - 8, 'center', '#9ca3af');
  }
}

function shortName(full: string): string {
  const [last, first, middle] = full.trim().split(/\s+/);
  if (!last || !first) return full;
  return `${last} ${first[0]}.${middle ? ` ${middle[0]}.` : ''}`;
}

/* ================= Карточка для мессенджера (1080×1350) ================= */

export const CARD = { w: 108, h: 150 }; // условные мм; рендер k=10 → 1080×1500

export function renderMessengerCard(canvas: HTMLCanvasElement, inv: Invoice, qr: QrMatrix | null, k: number, accent = '#4f46e5') {
  const p = prepare(canvas, CARD.w, CARD.h, k);
  p.fill(0, 0, CARD.w, CARD.h, '#f8fafc');
  // верхняя плашка
  p.fill(0, 0, CARD.w, 30, accent);
  p.font(11, 500);
  p.text(`Счёт № ${inv.number || '—'} от ${formatDateLong(inv.date)}`, 8, 11, 'left', 'rgba(255,255,255,.85)');
  p.font(28, 800);
  p.text(`${formatRub(invoiceTotal(inv)).replace(/,00$/, '')} ₽`, 8, 24, 'left', '#fff');

  // кому / за что
  let y = 39;
  p.font(9.5, 500);
  p.text('Получатель', 8, y, 'left', MUTED);
  p.font(12, 700);
  y = p.para(payeeTitle(inv.payee) || '—', 8, y + 5.2, CARD.w - 16, 5.2);
  p.font(9.5, 500);
  const what = inv.items.filter((i) => i.name.trim()).map((i) => i.name).join(', ');
  if (what) {
    y += 1;
    p.text('За что', 8, y, 'left', MUTED);
    p.font(11, 500);
    const lines = p.wrap(what, CARD.w - 16).slice(0, 2);
    lines.forEach((l, i) => p.text(i === 1 && p.wrap(what, CARD.w - 16).length > 2 ? `${l}…` : l, 8, y + 5 + i * 4.8));
    y += 5 + lines.length * 4.8;
  }

  // QR в белой карточке
  const qs = 50;
  const box = qs + 10;
  const bx = (CARD.w - box) / 2;
  const by = y + 5;
  p.ctx.save();
  p.ctx.shadowColor = 'rgba(15,23,42,.12)';
  p.ctx.shadowBlur = 3 * k;
  p.fill(bx, by, box, box, '#fff');
  p.ctx.restore();
  if (qr) p.qr(qr, bx + 5, by + 5, qs);

  // инструкция
  let iy = by + box + 7;
  p.font(9.5, 700);
  p.text('Как оплатить с телефона', CARD.w / 2, iy, 'center');
  p.font(8.8);
  iy += 5;
  for (const s of ['1. Сохраните эту картинку', '2. Приложение банка → «Оплата по QR»', '3. Выберите «Из галереи» — реквизиты заполнятся']) {
    p.text(s, CARD.w / 2, iy, 'center', '#374151');
    iy += 4.4;
  }
}

/* ================= Лист квитанций (2 на A4) ================= */

export interface ReceiptDraw {
  payerName: string;
  sum: number;
  purpose: string;
  qr: QrMatrix;
}

export function renderReceiptSheet(
  canvas: HTMLCanvasElement,
  payee: Payee,
  title: string,
  rows: ReceiptDraw[],
  k: number,
  watermark = true,
) {
  const p = prepare(canvas, A4.w, A4.h, k);
  const slotH = A4.h / 2;
  rows.slice(0, 2).forEach((r, i) => {
    const top = i * slotH;
    if (i === 1) p.line(5, top, A4.w - 5, top, 0.25, '#9ca3af', [2, 1.5]);
    if (i === 1) {
      p.font(7);
      p.text('✂ линия отреза', A4.w - 6, top - 1.2, 'right', '#9ca3af');
    }
    drawReceipt(p, payee, title, r, 15, top + 14, A4.w - 30);
  });
  if (watermark) {
    p.font(7);
    p.text('Квитанции с QR-кодом сделаны бесплатно на qrstars.ru', A4.w / 2, A4.h - 6, 'center', '#9ca3af');
  }
}

function drawReceipt(p: Pen, payee: Payee, title: string, r: ReceiptDraw, x: number, y: number, w: number) {
  const qrSize = 46;
  const left = w - qrSize - 10;
  p.font(13, 700);
  p.text(title || 'Квитанция на оплату', x, y);
  p.font(8.5);
  p.text('Извещение · оплата по QR-коду в приложении любого банка', x, y + 5, 'left', MUTED);

  let cy = y + 14;
  const row = (label: string, value: string, bold = false) => {
    p.font(8.5);
    p.text(label, x, cy, 'left', MUTED);
    p.font(bold ? 10.5 : 9.5, bold ? 700 : 400);
    const lines = p.wrap(value || '—', left - 34);
    lines.forEach((l, i) => p.text(l, x + 34, cy + i * 4.6));
    cy += Math.max(1, lines.length) * 4.6 + 2.6;
  };
  row('Плательщик', r.payerName, true);
  row('Назначение', r.purpose);
  row('Сумма', `${formatRub(r.sum)} ₽`, true);
  cy += 1.5;
  p.line(x, cy - 3, x + left, cy - 3, 0.2, '#d1d5db');
  row('Получатель', payeeTitle(payee));
  row('ИНН', payee.inn + (payee.kind === 'company' && payee.kpp ? `   КПП ${payee.kpp}` : ''));
  row('Счёт', payee.acc);
  row('Банк', `${payee.bank}, БИК ${payee.bic}`);
  row('Корр. счёт', payee.corr);

  const qx = x + w - qrSize;
  p.rect(qx - 4, y - 6, qrSize + 8, qrSize + 18, 0.3, '#d1d5db');
  p.qr(r.qr, qx, y - 2, qrSize);
  p.font(8, 600);
  p.text('Наведите камеру', qx + qrSize / 2, y + qrSize + 3.5, 'center');
  p.font(7.2);
  p.text('в приложении банка', qx + qrSize / 2, y + qrSize + 7, 'center', MUTED);

  cy += 4;
  p.font(8.5);
  p.text('Подпись плательщика ______________     Дата ____________', x, cy, 'left', MUTED);
}
