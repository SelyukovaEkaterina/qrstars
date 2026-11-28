import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildEventStarter, parseEventStarterInput } from "./setup-starter-event";
import { parsePageBlocks } from "./page-blocks";

describe("event starter", () => {
  it("requires a date and caps field lengths", () => {
    assert.equal(parseEventStarterInput({}).ok, false);
    assert.equal(parseEventStarterInput({ eventDate: "x".repeat(81) }).ok, false);
    const ok = parseEventStarterInput({ eventDate: " 15 марта,\n 19:00 ", eventTemplate: "party" });
    assert.ok(ok.ok);
    assert.equal(ok.ok && ok.value.date, "15 марта, 19:00");
    assert.equal(ok.ok && ok.value.template, "party");
    const unknown = parseEventStarterInput({ eventDate: "завтра", eventTemplate: "rave" });
    assert.equal(unknown.ok && unknown.value.template, "conference");
  });

  it("turns program and people into block pages", () => {
    const starter = buildEventStarter({
      template: "conference",
      date: "15 марта",
      place: "",
      about: "<b>жирный</b>",
      program: "10.00-11.30 Доклад\n- 12:00 — Обед\nСвободное общение",
      people: "Анна — маркетолог\nАнна-Мария Ли",
    });
    const [about, program, people] = starter.pages;
    assert.equal(about.type, "HTML");
    assert.match(about.content, /&lt;b&gt;жирный&lt;\/b&gt;/);
    assert.equal(program.type, "BLOCKS");
    const schedule = parsePageBlocks(program.content).blocks[0];
    assert.ok(schedule.type === "schedule");
    assert.deepEqual(
      schedule.days[0].items.map((i) => [i.start, i.end, i.title]),
      [["10:00", "11:30", "Доклад"], ["12:00", "", "Обед"], ["", "", "Свободное общение"]],
    );
    const ppl = parsePageBlocks(people.content).blocks[0];
    assert.ok(ppl.type === "people");
    assert.deepEqual(ppl.items.map((p) => [p.name, p.role]), [["Анна", "маркетолог"], ["Анна-Мария Ли", ""]]);
  });

  it("creates only the sections the owner filled in", () => {
    const only = buildEventStarter({ template: "conference", date: "15 марта", place: "", about: "", program: "", people: "" });
    assert.deepEqual(only.pages.map((p) => p.key), ["about"]);
    assert.equal(only.subtitle, "15 марта");
    const full = buildEventStarter({
      template: "party",
      date: "31 декабря, 22:00",
      place: "Лофт «Кислород», ул. Ленина, 1",
      about: "Новогодняя ночь",
      program: "22:00 Сбор",
      people: "DJ Nova — house",
    });
    assert.deepEqual(full.pages.map((p) => p.key), ["about", "program", "people"]);
    assert.equal(full.subtitle, "31 декабря, 22:00 · Лофт «Кислород»");
    assert.equal(full.pages[2].menuItemLabel, "Артисты");
    assert.match(full.pages[0].content, /<strong>Где:<\/strong> Лофт «Кислород», ул\. Ленина, 1/);
  });
});
