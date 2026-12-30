import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  blockHasContent,
  currentScheduleIndex,
  formatScheduleDate,
  pageBlocksProblem,
  pageTemplateDoc,
  parsePageBlocks,
  parsePeopleText,
  parseScheduleText,
  serializePageBlocks,
  PAGE_TEMPLATES,
} from "./page-blocks";

describe("page blocks", () => {
  it("drops unknown blocks, garbage JSON and unsafe links", () => {
    assert.deepEqual(parsePageBlocks("not json"), { v: 1, blocks: [] });
    const doc = parsePageBlocks({
      blocks: [
        { type: "script", text: "x" },
        { type: "buttons", items: [{ label: "Билеты", url: "javascript:alert(1)" }, { label: "Чат", url: "t.me/chat" }] },
        { type: "people", items: [{ name: "Анна", photoUrl: "data:image/png;base64,AAA", link: "vk.com/anna" }, { name: "" }] },
        { type: "people", items: [{ name: "Игорь", photoUrl: "/storage/a/b.jpg" }, { name: "Олег", photoUrl: "/storage/../etc" }] },
      ],
    });
    assert.equal(doc.blocks.length, 3);
    const [buttons, people, people2] = doc.blocks;
    assert.ok(buttons.type === "buttons");
    assert.deepEqual(buttons.items, [{ label: "Чат", url: "https://t.me/chat" }]);
    assert.ok(people.type === "people");
    assert.equal(people.items.length, 1);
    assert.equal(people.items[0].photoUrl, "");
    assert.equal(people.items[0].link, "https://vk.com/anna");
    assert.ok(people2.type === "people");
    assert.equal(people2.items[0].photoUrl, "/storage/a/b.jpg");
    assert.equal(people2.items[1].photoUrl, "");
  });

  it("keeps ids stable and round-trips through JSON", () => {
    const doc = parsePageBlocks({ blocks: [{ id: "block_1", type: "text", title: "Привет", text: "a\r\nb" }] });
    assert.equal(doc.blocks[0].id, "block_1");
    const again = parsePageBlocks(serializePageBlocks(doc));
    assert.deepEqual(again, doc);
    assert.ok(again.blocks[0].type === "text" && again.blocks[0].text === "a\nb");
  });

  it("normalizes schedule times and skips empty rows", () => {
    const doc = parsePageBlocks({
      blocks: [
        { type: "schedule", days: [{ date: "2027-03-15", items: [{ start: "9.30", end: "25:00", title: "Кофе" }, { start: "10:00" }] }] },
      ],
    });
    const b = doc.blocks[0];
    assert.ok(b.type === "schedule");
    assert.deepEqual(b.days[0].items, [{ start: "09:30", end: "", title: "Кофе", speaker: "", note: "" }]);
    assert.equal(b.days[0].date, "2027-03-15");
  });

  it("shows schedule days that have only a name or a date", () => {
    const sched = (days: unknown[]) => parsePageBlocks({ blocks: [{ type: "schedule", days }] }).blocks[0];
    assert.equal(blockHasContent(sched([{ label: "Клуб в 16:00", date: "2027-01-03", items: [] }])), true);
    assert.equal(blockHasContent(sched([{ label: "", date: "2027-01-03" }])), true);
    assert.equal(blockHasContent(sched([{ label: "Клуб" }])), true);
    assert.equal(blockHasContent(sched([{ label: "" }, { label: "День 2" }])), false);
    assert.equal(formatScheduleDate("2027-01-03"), "3 января, воскресенье");
    assert.equal(formatScheduleDate(""), "");
  });

  it("photos keep only safe urls", () => {
    const b = parsePageBlocks({
      blocks: [{ type: "photos", items: [{ url: "/storage/files/u/a.jpg", caption: " Афиша " }, { url: "javascript:alert(1)" }, { url: "/storage/../x" }] }],
    }).blocks[0];
    assert.ok(b.type === "photos");
    assert.deepEqual(b.items, [{ url: "/storage/files/u/a.jpg", caption: "Афиша" }]);
    assert.equal(blockHasContent(b), true);
    assert.equal(blockHasContent(parsePageBlocks({ blocks: [{ type: "photos", items: [] }] }).blocks[0]), false);
  });

  it("polls need a question, two options and a server form", () => {
    const doc = parsePageBlocks({ blocks: [{ type: "poll", question: "Куда идём?", options: ["Бар", "бар", "", "Кино"], formId: "<x>" }] });
    const poll = doc.blocks[0];
    assert.ok(poll.type === "poll");
    assert.deepEqual(poll.options, ["Бар", "Кино"]);
    assert.equal(poll.formId, "");
    assert.equal(blockHasContent(poll), false);
    assert.equal(pageBlocksProblem(parsePageBlocks({ blocks: [{ type: "poll", question: "?", options: ["a"] }] })) !== null, true);
  });

  it("parses pasted schedule and people lists", () => {
    assert.deepEqual(parseScheduleText("10:00 — Открытие\n10.30-11.30 Доклад про отзывы — Анна Смирнова\nОбед"), [
      { start: "10:00", end: "", title: "Открытие", speaker: "", note: "" },
      { start: "10:30", end: "11:30", title: "Доклад про отзывы", speaker: "Анна Смирнова", note: "" },
      { start: "", end: "", title: "Обед", speaker: "", note: "" },
    ]);
    assert.deepEqual(
      parsePeopleText("Анна — маркетолог\nDJ Nova").map((p) => [p.name, p.role]),
      [["Анна", "маркетолог"], ["DJ Nova", ""]],
    );
  });

  it("highlights the item that is going on now", () => {
    const day = {
      label: "",
      date: "2027-03-15",
      items: [
        { start: "10:00", end: "", title: "A", speaker: "", note: "" },
        { start: "11:00", end: "11:30", title: "B", speaker: "", note: "" },
        { start: "13:00", end: "", title: "C", speaker: "", note: "" },
      ],
    };
    assert.equal(currentScheduleIndex(day, new Date(2027, 2, 15, 10, 40)), 0);
    assert.equal(currentScheduleIndex(day, new Date(2027, 2, 15, 11, 45)), -1);
    assert.equal(currentScheduleIndex(day, new Date(2027, 2, 15, 13, 10)), 2);
    assert.equal(currentScheduleIndex(day, new Date(2027, 2, 16, 10, 40)), -1);
  });

  it("templates produce valid documents with unique ids", () => {
    for (const t of PAGE_TEMPLATES) {
      const doc = pageTemplateDoc(t.id);
      assert.ok(doc.blocks.length > 0, t.id);
      assert.equal(new Set(doc.blocks.map((b) => b.id)).size, doc.blocks.length);
    }
    assert.equal(new Set(PAGE_TEMPLATES.map((t) => t.id)).size, PAGE_TEMPLATES.length);
  });
});
