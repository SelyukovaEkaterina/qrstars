import { test } from "node:test";
import assert from "node:assert/strict";
import { formatGeoRegion } from "./geoip";
import { RU_SUBDIVISIONS, RU_CITIES } from "./geo-names-ru";

const ru = { iso_code: "RU", names: { ru: "Россия", en: "Russia" } };
const n = (en: string) => ({ names: { en } });

test("город и регион России — по-русски", () => {
  assert.equal(
    formatGeoRegion({ city: n("Ufa"), subdivisions: [n("Bashkortostan Republic")], country: ru }),
    "Уфа, Башкортостан",
  );
  assert.equal(
    formatGeoRegion({ city: n("Kazan’"), subdivisions: [n("Tatarstan Republic")], country: ru }),
    "Казань, Татарстан",
  );
});

test("Москва и Петербург не дублируются, районы отбрасываются", () => {
  assert.equal(
    formatGeoRegion({
      city: n("Moscow (Tsentralnyy administrativnyy okrug)"),
      subdivisions: [n("Moscow")],
      country: ru,
    }),
    "Москва",
  );
  assert.equal(
    formatGeoRegion({ city: n("Pargolovo"), subdivisions: [n("St.-Petersburg")], country: ru }),
    "Санкт-Петербург",
  );
});

test("посёлок вместо города — только регион", () => {
  assert.equal(
    formatGeoRegion({ city: n("Stolbishche"), subdivisions: [n("Tatarstan Republic")], country: ru }),
    "Татарстан",
  );
  assert.equal(
    formatGeoRegion({
      city: n("Chita"),
      subdivisions: [n("Zabaykalskiy (Transbaikal) Kray")],
      country: ru,
    }),
    "Чита, Забайкальский край",
  );
});

test("неизвестный регион без города — страна", () => {
  assert.equal(formatGeoRegion({ city: n("Nowhere"), subdivisions: [n("Atlantis")], country: ru }), "Россия");
});

test("зарубежье — страна по-русски, английский город не показываем", () => {
  assert.equal(
    formatGeoRegion({
      city: n("Helsinki"),
      subdivisions: [n("Uusimaa")],
      country: { iso_code: "FI", names: { ru: "Финляндия", en: "Finland" } },
    }),
    "Финляндия",
  );
});

test("в словарях нет латиницы", () => {
  for (const v of [...RU_SUBDIVISIONS.values(), ...RU_CITIES.values()]) {
    assert.doesNotMatch(v, /[a-z]/i, v);
  }
});
