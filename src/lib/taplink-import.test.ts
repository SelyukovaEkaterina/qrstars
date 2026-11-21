import { test } from "node:test";
import assert from "node:assert/strict";
import { FREE_CARD_GALLERY, normalizeCardGallery, toPublicBusinessCard } from "./business-card";
import {
  TAPLINK_CUSTOM_DOMAIN_ERROR,
  cleanTaplinkText,
  extractTaplinkData,
  parseTaplinkInput,
  taplinkToCardDraft,
} from "./taplink-import";

test("parseTaplinkInput принимает ссылки taplink и ник", () => {
  assert.deepEqual(parseTaplinkInput("https://taplink.cc/salon_rose"), { ok: true, slug: "salon_rose" });
  assert.deepEqual(parseTaplinkInput("taplink.cc/salon.rose/"), { ok: true, slug: "salon.rose" });
  assert.deepEqual(parseTaplinkInput("https://taplink.ru/salon_rose/p/abc123/"), { ok: true, slug: "salon_rose" });
  assert.deepEqual(parseTaplinkInput("@salon_rose"), { ok: true, slug: "salon_rose" });
  assert.deepEqual(
    parseTaplinkInput("Наша страница: https://taplink.cc/salon_rose, заходите!"),
    { ok: true, slug: "salon_rose" },
  );
});

test("parseTaplinkInput отклоняет чужие домены и служебные пути", () => {
  assert.deepEqual(parseTaplinkInput("https://salon-rose.ru"), { ok: false, error: TAPLINK_CUSTOM_DOMAIN_ERROR });
  assert.equal(parseTaplinkInput("https://taplink.cc/profile/").ok, false);
  assert.equal(parseTaplinkInput("https://taplink.cc/").ok, false);
  assert.equal(parseTaplinkInput("http://127.0.0.1/x").ok, false);
  assert.equal(parseTaplinkInput("").ok, false);
  assert.equal(parseTaplinkInput("javascript:alert(1)").ok, false);
});

test("cleanTaplinkText убирает теги и сущности, сохраняет переносы", () => {
  assert.equal(cleanTaplinkText("<b>Салон</b>&nbsp;красоты<br>на Ленина"), "Салон красоты\nна Ленина");
  assert.equal(cleanTaplinkText("a​b"), "ab");
  assert.equal(cleanTaplinkText(null), "");
});

const account = {
  nickname: "salon_rose",
  avatar: { path: "7/7/5/e/", title: "Салон «Роза»", bio: "Маникюр и брови" },
};
const data = {
  page_id: 1,
  fields: [
    {
      section: null,
      items: [
        { block_type_name: "avatar", options: [] },
        { block_type_name: "text", options: { text: "Работаем с 2015 года.<br>Стерильные инструменты.", text_size: "md" } },
        { block_type_name: "link", options: { title: "Онлайн-запись", value: "https://dikidi.net/123" } },
        { block_type_name: "link", options: { title: "Позвонить", value: "tel:+7 999 111-22-33" } },
        {
          block_type_name: "messenger",
          options: {
            items: [
              { n: "whatsapp", v: "79991112233", link: { b: "https://api.whatsapp.com/send?phone=79991112233&text=" } },
              { n: "telegram", v: "salon_rose_bot", link: { b: "https://t.me/salon_rose_bot" } },
            ],
          },
        },
        {
          block_type_name: "socialnetworks",
          options: {
            items: [
              { n: "vk", t: "VK", link: { b: "https://vk.com/salon_rose" } },
              { n: "tg", t: "Канал", link: { b: "https://t.me/salon_rose_news" } },
            ],
          },
        },
        {
          block_type_name: "pricing",
          options: { fields: [{ title: "Маникюр с покрытием  ", price: 1500 }, { title: "Брови", price: "от 800" }] },
        },
        {
          block_type_name: "map",
          options: { markers: [{ title: "ул. Виноградная, 18", text: "Ежедневно с 10:00 до 22:00" }] },
        },
        { block_type_name: "collapse", options: { fields: [{ title: "Возврат", text: "В течение 7 дней" }] } },
        {
          block_type_name: "pictures",
          options: {
            list: [
              { p: { filename: "f/e/a/9/62942227.jpg?0" }, t: "Маникюр «омбре»", s: "" },
              { p: { filename: "b/8/3/2/62942231.png?0" }, t: "", s: "До и после" },
              { p: { filename: "../../etc/passwd" }, t: "плохая" },
            ],
          },
        },
        { block_type_name: "banner", options: { p: { filename: "6/c/f/b/62941566.webp?0" } } },
        { block_type_name: "html", options: { html: "<script>alert(1)</script>" } },
        { block_type_name: "link", options: { title: "Плохая", value: "javascript:alert(1)" } },
      ],
    },
  ],
};
const html = `<html><head>
<meta property="og:image" content="https://taplink.st/a/7/7/5/e/df656.jpg?249">
<meta property="og:title" content="salon_rose at Taplink"/>
</head><body><script>
window.account = ${JSON.stringify(account)};
	window.data = ${JSON.stringify(data)};
</script></body></html>`;

test("extractTaplinkData достаёт блоки, профиль и og-картинку", () => {
  const page = extractTaplinkData(html);
  assert.ok(page);
  assert.equal(page.blocks.length, 13);
  assert.equal(page.blocks[0].type, "avatar");
  assert.equal((page.account?.nickname as string) ?? "", "salon_rose");
  assert.equal(page.ogImage, "https://taplink.st/a/7/7/5/e/df656.jpg?249");
  assert.equal(extractTaplinkData("<html>нет данных</html>"), null);
});

test("taplinkToCardDraft переводит блоки в поля визитки", () => {
  const page = extractTaplinkData(html);
  assert.ok(page);
  const { draft, report } = taplinkToCardDraft(page);
  assert.equal(draft.fullName, "Салон «Роза»");
  assert.equal(draft.title, "Маникюр и брови");
  assert.equal(draft.phone, "+7 999 111-22-33");
  assert.equal(draft.whatsapp, "+79991112233");
  assert.equal(draft.telegram, "@salon_rose_bot");
  assert.equal(draft.address, "ул. Виноградная, 18");
  assert.equal(draft.workHours, "Ежедневно с 10:00 до 22:00");
  assert.deepEqual(draft.services, [
    { name: "Маникюр с покрытием", price: "1 500 ₽" },
    { name: "Брови", price: "от 800" },
  ]);
  assert.deepEqual(draft.socialLinks, [
    { type: "custom", url: "https://dikidi.net/123", label: "Онлайн-запись" },
    { type: "vk", url: "https://vk.com/salon_rose" },
    { type: "telegram", url: "https://t.me/salon_rose_news" },
  ]);
  assert.match(draft.about ?? "", /Работаем с 2015 года\.\nСтерильные инструменты\./);
  assert.match(draft.about ?? "", /Возврат\nВ течение 7 дней/);
  assert.equal(draft.avatarSourceUrl, "https://taplink.st/a/7/7/5/e/df656.jpg?249");
  assert.deepEqual(draft.gallerySources, [
    { url: "https://taplink.st/p/f/e/a/9/62942227.jpg", caption: "Маникюр «омбре»" },
    { url: "https://taplink.st/p/b/8/3/2/62942231.png", caption: "До и после" },
    { url: "https://taplink.st/p/6/c/f/b/62941566.webp" },
  ]);
  assert.deepEqual(report.skipped, { html: 1 });
  assert.ok(report.imported.includes("фото работ: 3"));
  assert.ok(report.imported.includes("имя"));
  assert.ok(report.imported.includes("услуг: 2"));
});

test("taplinkToCardDraft без профиля берёт имя из заголовка или og:title", () => {
  const { draft } = taplinkToCardDraft({
    blocks: [{ type: "text", options: { text: "Мастер Сергей", text_size: "h2" } }],
    account: null,
    ogImage: null,
    ogTitle: "sergey at Taplink",
  });
  assert.equal(draft.fullName, "Мастер Сергей");
  assert.equal(draft.avatarSourceUrl, null);
  const fallback = taplinkToCardDraft({ blocks: [], account: null, ogImage: null, ogTitle: "sergey at Taplink" });
  assert.equal(fallback.draft.fullName, "sergey");
});

test("normalizeCardGallery пропускает только наше хранилище и http(s)", () => {
  assert.deepEqual(
    normalizeCardGallery([
      { url: "/storage/a/b.jpg", caption: "  Работа  " },
      { url: "https://example.com/x.png" },
      { url: "javascript:alert(1)" },
      { url: "//evil.example/x.png" },
      { url: "data:image/png;base64,AAAA" },
      { url: "/storage/a\"onerror=\"x.jpg" },
      "мусор",
    ]),
    [{ url: "/storage/a/b.jpg", caption: "Работа" }, { url: "https://example.com/x.png" }],
  );
  const many = Array.from({ length: 20 }, (_, i) => ({ url: `/storage/${i}.jpg` }));
  assert.equal(normalizeCardGallery(many).length, 12);
  assert.deepEqual(normalizeCardGallery(null), []);
});

test("toPublicBusinessCard показывает на FREE первые 3 фото, на PRO — все", () => {
  const row = {
    id: "c", fullName: "Мастер", title: null, company: null, phone: null, email: null, website: null,
    address: null, about: null, avatarUrl: null, socialLinks: [], accentColor: "#000000",
    gallery: Array.from({ length: 7 }, (_, i) => ({ url: `/storage/${i}.jpg` })),
  };
  assert.equal(toPublicBusinessCard(row).gallery?.length, FREE_CARD_GALLERY);
  assert.equal(toPublicBusinessCard(row, { paid: false }).gallery?.[2]?.url, "/storage/2.jpg");
  assert.equal(toPublicBusinessCard(row, { paid: true }).gallery?.length, 7);
});
