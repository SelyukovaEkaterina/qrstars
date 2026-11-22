import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TWO_GIS_URL_INVALID_ERROR,
  TWO_GIS_URL_NOT_A_LINK_ERROR,
  TWO_GIS_URL_OTHER_SITE_ERROR,
  TWO_GIS_URL_REQUIRED_ERROR,
  TWO_GIS_URL_NOT_CARD_WARNING,
  checkTwoGisInput,
  extractPastedUrl,
  isYandexMapsLink,
  normalizeTwoGisUrl,
  twoGisUrlError,
  utmPointsToTwoGis,
} from "./two-gis-url";
import { defaultReviewRoutingFor, effectiveReviewRouting, DEFAULT_REVIEW_ROUTING } from "./review-routing";

describe("pasted text with a link", () => {
  it("takes the link out of the text copied by «Поделиться»", () => {
    assert.equal(
      normalizeTwoGisUrl("Кафе Ромашка, Ленина 1\nhttps://go.2gis.com/abc12"),
      "https://go.2gis.com/abc12"
    );
    assert.equal(
      normalizeTwoGisUrl("Мы в 2ГИС: 2gis.ru/moscow/firm/70000001012345678."),
      "https://2gis.ru/moscow/firm/70000001012345678"
    );
    assert.equal(extractPastedUrl("  https://example.com/a b "), "https://example.com/a");
    assert.equal(extractPastedUrl("example.com"), "example.com");
  });

  it("explains what is wrong with the input", () => {
    assert.equal(twoGisUrlError("Кафе Ромашка"), TWO_GIS_URL_NOT_A_LINK_ERROR);
    assert.equal(twoGisUrlError("Ромашка"), TWO_GIS_URL_NOT_A_LINK_ERROR);
    assert.equal(twoGisUrlError("https://vk.com/romashka"), TWO_GIS_URL_OTHER_SITE_ERROR);
    assert.equal(twoGisUrlError("https://2gis.ru/moscow/search/кафе"), TWO_GIS_URL_INVALID_ERROR);
  });

  it("detects a Yandex Maps link pasted into the 2GIS field", () => {
    assert.equal(isYandexMapsLink("https://yandex.ru/maps/org/romashka/1234567890/"), true);
    assert.equal(isYandexMapsLink("yandex.ru/maps/-/CDabc"), true);
    assert.equal(isYandexMapsLink("https://yandex.ru/search/?text=1"), false);
    assert.equal(isYandexMapsLink("https://2gis.ru/moscow/firm/1"), false);
  });
});

describe("normalizeTwoGisUrl", () => {
  it("keeps city and firm id, drops coordinates, search path and query", () => {
    assert.equal(
      normalizeTwoGisUrl("https://2gis.ru/moscow/firm/70000001012345678/37.6,55.7?m=1"),
      "https://2gis.ru/moscow/firm/70000001012345678"
    );
    assert.equal(
      normalizeTwoGisUrl("2gis.ru/spb/search/кафе/firm/5348552838612345/30.3,59.9"),
      "https://2gis.ru/spb/firm/5348552838612345"
    );
    assert.equal(normalizeTwoGisUrl("https://2gis.kz/firm/123"), "https://2gis.kz/firm/123");
  });

  it("accepts go.2gis.com short links from «Поделиться»", () => {
    assert.equal(normalizeTwoGisUrl("https://go.2gis.com/abc12/"), "https://go.2gis.com/abc12");
  });

  it("accepts geo links from «Поделиться» when the id is an organization", () => {
    assert.equal(
      normalizeTwoGisUrl("https://2gis.ru/vladivostok/geo/70000001094351190?inv_by=366c4fa5994e4b379b712744711ff55b&inv_ts=1794726701"),
      "https://2gis.ru/vladivostok/firm/70000001094351190"
    );
    assert.equal(
      normalizeTwoGisUrl("2gis.ru/ntagil/geo/70000001089909213?inv_by=e02a&inv_ts=1795162303"),
      "https://2gis.ru/ntagil/firm/70000001089909213"
    );
    assert.equal(
      normalizeTwoGisUrl("https://2gis.ru/chelyabinsk/geo/2111590606311903/61.294820,55.192804?inv_by=7f61"),
      "https://2gis.ru/chelyabinsk/firm/2111590606311903"
    );
    assert.equal(
      normalizeTwoGisUrl("Студия восковой депиляции https://2gis.ru/kirov/geo/70000001119100767?inv_by=a123&inv_ts=179"),
      "https://2gis.ru/kirov/firm/70000001119100767"
    );
    assert.equal(twoGisUrlError("https://2gis.ru/minvody/geo/70000001103748650"), null);
  });

  it("accepts the reviews page and the 2GIS account branch link", () => {
    assert.equal(
      normalizeTwoGisUrl("https://2gis.ru/ufa/reviews/70000001112860221/addReview?utm_source=lk"),
      "https://2gis.ru/ufa/firm/70000001112860221"
    );
    assert.equal(
      normalizeTwoGisUrl("https://account.2gis.com/orgs/2111599196704278/branches/70000001103821591"),
      "https://2gis.ru/firm/70000001103821591"
    );
    assert.equal(normalizeTwoGisUrl("https://account.2gis.com/orgs/2111599196704278/company"), null);
  });

  it("rejects search, buildings, homepage and other hosts", () => {
    assert.equal(normalizeTwoGisUrl("https://2gis.ru/moscow/geo/70030076129396767"), null);
    assert.equal(normalizeTwoGisUrl("https://2gis.ru/moscow/search/кафе"), null);
    assert.equal(normalizeTwoGisUrl("https://2gis.ru/moscow/geo/4504235282712345"), null);
    assert.equal(normalizeTwoGisUrl("https://2gis.ru/"), null);
    assert.equal(normalizeTwoGisUrl("https://go.2gis.com/"), null);
    assert.equal(normalizeTwoGisUrl("https://evil2gis.ru/moscow/firm/1"), null);
    assert.equal(normalizeTwoGisUrl("javascript:alert(1)"), null);
  });

  it("returns readable errors", () => {
    assert.equal(twoGisUrlError(""), TWO_GIS_URL_REQUIRED_ERROR);
    assert.equal(twoGisUrlError("https://2gis.ru/moscow"), TWO_GIS_URL_INVALID_ERROR);
    assert.equal(twoGisUrlError("https://2gis.ru/moscow/firm/1"), null);
  });

  it("detects 2GIS in UTM", () => {
    assert.equal(utmPointsToTwoGis("reviews_landing", "2gis"), true);
    assert.equal(utmPointsToTwoGis("reviews_landing", "blog-qr-kod-dlya-otzyvov-2gis"), true);
    assert.equal(utmPointsToTwoGis("reviews_landing", "hero", null), false);
  });
});

describe("checkTwoGisInput (soft)", () => {
  it("normalizes a card without warning", () => {
    assert.deepEqual(checkTwoGisInput("https://2gis.ru/kirov/geo/70000001119100767?inv_by=a"), {
      ok: true,
      url: "https://2gis.ru/kirov/firm/70000001119100767",
    });
  });

  it("lets a 2GIS link that is not a card through with a warning", () => {
    const r = checkTwoGisInput("https://2gis.ru/moscow/geo/70030076129396767");
    assert.equal(r.ok, true);
    assert.ok(r.ok && r.warning);
    if (r.ok && r.warning) {
      assert.equal(r.reason, "two_gis_not_card");
      assert.equal(r.warning, TWO_GIS_URL_NOT_CARD_WARNING);
      assert.equal(r.url, "https://2gis.ru/moscow/geo/70030076129396767");
    }
  });

  it("lets another site through with a warning naming it", () => {
    const r = checkTwoGisInput("Мы в Google: www.google.com/maps/place/Romashka");
    assert.ok(r.ok && r.warning);
    if (r.ok && r.warning) {
      assert.equal(r.reason, "other_site");
      assert.match(r.warning, /google\.com/);
      assert.equal(r.url, "https://www.google.com/maps/place/Romashka");
    }
  });

  it("still rejects non-links and non-http schemes", () => {
    assert.deepEqual(checkTwoGisInput(""), { ok: false, error: TWO_GIS_URL_REQUIRED_ERROR });
    assert.deepEqual(checkTwoGisInput("Кафе Ромашка"), { ok: false, error: TWO_GIS_URL_NOT_A_LINK_ERROR });
    assert.deepEqual(checkTwoGisInput("+7 900 123-45-67"), { ok: false, error: TWO_GIS_URL_NOT_A_LINK_ERROR });
    assert.equal(checkTwoGisInput("javascript:alert(1)").ok, false);
    assert.equal(checkTwoGisInput("ftp://2gis.ru/firm/1").ok, false);
  });
});

describe("defaultReviewRoutingFor", () => {
  it("routes 4–5★ to 2GIS only when Yandex is missing", () => {
    const twoGisOnly = defaultReviewRoutingFor({ yandexMapsUrl: null, twoGisUrl: "https://2gis.ru/firm/1" });
    assert.equal(twoGisOnly[5].action, "TWO_GIS");
    assert.deepEqual(twoGisOnly[4].platformList, [{ type: "TWO_GIS" }]);
    assert.equal(twoGisOnly[2].action, "COMPLAINT");

    const both = defaultReviewRoutingFor({ yandexMapsUrl: "https://yandex.ru/maps/org/x/1/", twoGisUrl: "https://2gis.ru/firm/1" });
    assert.equal(both, DEFAULT_REVIEW_ROUTING);
    assert.equal(defaultReviewRoutingFor({ yandexMapsUrl: null, twoGisUrl: null }), DEFAULT_REVIEW_ROUTING);
  });

  it("ignores saved scenarios on FREE but keeps them on PRO", () => {
    const saved = { "5": { action: "THANKS" } };
    const urls = { yandexMapsUrl: null, twoGisUrl: "https://2gis.ru/firm/1" };
    assert.equal(effectiveReviewRouting(false, saved, urls)[5].action, "TWO_GIS");
    assert.equal(effectiveReviewRouting(true, saved, urls)[5].action, "THANKS");
    assert.equal(effectiveReviewRouting(true, null, urls)[5].action, "TWO_GIS");
  });
});
