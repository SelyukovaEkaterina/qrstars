import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeQrContent } from "./describe";

const value = (data: string, label: string) => describeQrContent(data).rows.find((r) => r.label === label)?.value;

describe("describeQrContent", () => {
  it("ссылки: обычная, без протокола, карты, одноразовая", () => {
    const u = describeQrContent("https://example.com/a");
    assert.equal(u.kind, "url");
    assert.equal(u.traceUrl, "https://example.com/a");
    assert.equal(u.traceOnClick, false);
    assert.equal(describeQrContent("qrstars.ru/blog").href, "https://qrstars.ru/blog");
    assert.equal(describeQrContent("https://yandex.ru/maps/org/1").title, "Ссылка на Яндекс Карты");
    for (const s of ["https://a.ru/login?x=1", "https://a.ru/?token=1", "https://a.ru/invite/abc"]) {
      assert.equal(describeQrContent(s).traceOnClick, true, s);
    }
    assert.equal(describeQrContent("https://a.ru/authors").traceOnClick, false);
  });

  it("предупреждает о подозрительных адресах", () => {
    assert.match(describeQrContent("https://sberbank.ru@evil.com/").notes[0], /evil\.com/);
    assert.match(describeQrContent("http://1.2.3.4/").notes[0], /IP-адрес/);
    assert.match(describeQrContent("https://clck.ru/abc").notes[0], /короткая/);
    assert.match(describeQrContent("https://a.ru/app.apk").notes[0], /установочный/);
  });

  it("СБП не открываем сами", () => {
    const s = describeQrContent("https://qr.nspk.ru/AD10006M8KH234K782OQM0L13JI31LQD?type=02&bank=1&sum=150050&cur=RUB");
    assert.equal(s.kind, "sbp");
    assert.equal(s.traceUrl, undefined);
    assert.equal(s.rows[0].value, "Одноразовый");
    assert.match(s.rows[1].value, /1\s500,5/);
  });

  it("реквизиты, чек, Wi-Fi", () => {
    assert.equal(value("ST00012|Name=ИП Иванов|PersonalAcc=40802810000000000000|BIC=044525225|Sum=150050", "Сумма"), "1500.50 ₽");
    const check = "t=20261220T1530&s=349.90&fn=9960440300000000&i=12345&fp=1234567890&n=1";
    assert.equal(describeQrContent(check).kind, "receipt");
    assert.equal(value(check, "Дата"), "20.12.2026 15:30");
    const wifi = 'WIFI:T:WPA;S:Cafe\\;Bar;P:pa\\:ss\\\\1;;';
    assert.equal(value(wifi, "Сеть"), "Cafe;Bar");
    assert.equal(value(wifi, "Пароль"), "pa:ss\\1");
    assert.equal(value("WIFI:S:Open;T:nopass;;", "Пароль"), "без пароля");
  });

  it("контакт, событие, телефон, SMS, письмо, гео", () => {
    const v = "BEGIN:VCARD\nVERSION:3.0\nN:Петров;Иван;;;\nTEL;TYPE=CELL:+79990000000\nitem1.EMAIL:a@b.ru\nADR:;;Ленина\\, 1;Казань;;;\nEND:VCARD";
    assert.equal(value(v, "Имя"), "Петров Иван");
    assert.equal(value(v, "Email"), "a@b.ru");
    assert.equal(value(v, "Адрес"), "Ленина, 1, Казань");
    assert.equal(value("BEGIN:VEVENT\nSUMMARY:Встреча\nDTSTART:20261224T193000Z\nEND:VEVENT", "Начало"), "24.12.2026 19:30 UTC");
    assert.equal(describeQrContent("tel:+7 999 000-00-00").href, "tel:+79990000000");
    assert.equal(value("SMSTO:+7999:Привет: да", "Текст"), "Привет: да");
    assert.equal(value("sms:+7999?body=%D0%94%D0%B0", "Текст"), "Да");
    assert.equal(value("mailto:a@b.ru?subject=%D0%A2%D0%B5%D1%81%D1%82", "Тема"), "Тест");
    assert.match(describeQrContent("geo:55.75,37.61").href!, /pt=37\.61,55\.75/);
  });

  it("опасные и прикладные схемы не дают кнопку «Открыть»", () => {
    for (const s of ["javascript:alert(1)", "data:text/html,x", "tg://resolve?domain=a", "otpauth://totp/x?secret=ABC", "просто текст", "Иван. Привет"]) {
      assert.equal(describeQrContent(s).href, undefined, s);
    }
    assert.equal(describeQrContent("tg://resolve?domain=a").kind, "app");
    assert.equal(describeQrContent("просто текст").kind, "text");
  });
});
