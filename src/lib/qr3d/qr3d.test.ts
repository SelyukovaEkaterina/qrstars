import assert from "node:assert/strict";
import test from "node:test";
import { QR3D_BADGES, badgeSdf, shapeDistance } from "./badges";
import { QR3D_STYLES } from "./styles";
import { QR3D_BADGE_MOVES, QR3D_CAMERAS, QR3D_MOTION_DEFAULT, parseQr3dMotion, qr3dFrame } from "./motion";
import { alphaSdf, buildQr3dLogo, defaultLogoMode, describeLogo } from "./logo";
import { muxMp4 } from "./mp4";
import { normalizeQr3dText, qr3dSize } from "./presets";
import { markQr3dUsed, mskDay, qr3dFreeLeft } from "./quota";
import { rgbaToI420 } from "./session";

const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

test("модули темнее плиты минимум в 4,5 раза в каждом стиле, значке и кадре", () => {
  for (const s of QR3D_STYLES) for (const b of QR3D_BADGES) for (let i = 0; i < 24; i++) {
    const st = s.state(i / 24, b);
    for (const [x, y] of [[0, 5], [6, -4], [-13, 13], [9, 9], [14, 0]]) {
      const ink = st.cell(x, y, Math.hypot(x, y)).col;
      const ratio = (lum(st.plate.col) + 0.05) / (lum(ink) + 0.05);
      assert.ok(ratio >= 4.5, `${s.id}/${b.id} t=${i / 24}: ${ratio.toFixed(2)}`);
    }
    assert.ok((lum(st.plate.col) + 0.05) / (lum(st.finder.inner) + 0.05) >= 4.5, `${s.id}/${b.id}: глазок`);
  }
});

test("анимация зациклена", () => {
  for (const s of QR3D_STYLES) {
    const a = s.state(0, QR3D_BADGES[0]), b = s.state(0.99999, QR3D_BADGES[0]);
    assert.ok(Math.abs(a.yaw - b.yaw) < 0.01 && Math.abs(a.badge.z - b.badge.z) < 0.05, s.id);
    const turn = Math.abs(a.badge.rotY - b.badge.rotY) % (2 * Math.PI);
    assert.ok(Math.min(turn, 2 * Math.PI - turn) < 0.01, s.id);
  }
});

test("значки: рисунок внутри плашки, id уникальны", () => {
  assert.equal(new Set(QR3D_BADGES.map((b) => b.id)).size, QR3D_BADGES.length);
  for (const b of QR3D_BADGES) {
    if (b.id === "none") continue;
    const sdf = badgeSdf(b);
    assert.ok(sdf.subarray(0, 128 * 128).some((d) => d < -0.1), b.id);
    for (let a = 0; a < 360; a += 5) assert.ok(shapeDistance(b.glyph, 4.5 * Math.cos(a), 4.5 * Math.sin(a)) > 0, b.id);
  }
});

test("mp4: размеры боксов сходятся, цикл повторяет кадры", () => {
  const samples = [{ data: new Uint8Array(10), key: true, frame: 0 }, { data: new Uint8Array(5), key: false, frame: 1 }];
  const f = muxMp4({ width: 720, height: 720, fps: 24, avcC: new Uint8Array([1, 100, 0, 42]), samples, loops: 3 });
  const d = new DataView(f.buffer), types: string[] = [];
  let p = 0;
  while (p < f.length) { types.push(String.fromCharCode(...f.subarray(p + 4, p + 8))); p += d.getUint32(p); }
  assert.deepEqual(types, ["ftyp", "moov", "mdat"]);
  assert.equal(p, f.length);
});

test("ввод, размеры, цвет, лимит в день", () => {
  assert.equal(normalizeQr3dText(" t.me/kanal\n"), "https://t.me/kanal");
  assert.equal(normalizeQr3dText("кафе.рф"), "https://кафе.рф");
  assert.equal(normalizeQr3dText("https://a.ru/x"), "https://a.ru/x");
  assert.equal(normalizeQr3dText("просто текст"), "просто текст");
  assert.deepEqual([qr3dSize("vertical", "hd").width, qr3dSize("vertical", "hd").height], [1080, 1920]);
  assert.equal(qr3dSize("vertical", "fast").height % 8, 0);
  const yuv = rgbaToI420(new Uint8Array(16).fill(255), 2, 2);
  assert.deepEqual([...yuv], [235, 235, 235, 235, 128, 128]);
  const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  const now = Date.parse("2026-12-23T20:30:00Z");
  assert.equal(mskDay(now), "2026-12-23");
  assert.equal(qr3dFreeLeft(s, now), 1);
  markQr3dUsed(s, now);
  assert.equal(qr3dFreeLeft(s, now), 0);
  assert.equal(qr3dFreeLeft(s, now + 3600_000), 1, "после полуночи МСК");
});

test("движение: цикл замкнут, код не проходит сквозь фон, id проверяются", () => {
  for (const s of QR3D_STYLES) for (const c of QR3D_CAMERAS) for (const b of QR3D_BADGE_MOVES) {
    const m = { ...QR3D_MOTION_DEFAULT, camera: c.id, amp: "strong" as const, badgeMove: b.id };
    const near = (a: number, z: number) => { const d = Math.abs(a - z) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d) < 0.02; };
    const a = qr3dFrame(s, QR3D_BADGES[0], 0, m), z = qr3dFrame(s, QR3D_BADGES[0], 0.99999, m);
    assert.ok(near(a.yaw, z.yaw) && near(a.pitch, z.pitch) && near(a.badge.rotY, z.badge.rotY) && Math.abs(a.badge.z - z.badge.z) < 0.05, `${s.id}/${c.id}/${b.id}`);
    for (let i = 0; i < 24; i++) {
      const f = qr3dFrame(s, QR3D_BADGES[0], i / 24, m), back = 19.4 * (Math.abs(Math.sin(f.yaw)) + Math.abs(Math.sin(f.pitch))) + 1.7;
      assert.ok(back < (f.deep ? 22 : 11) + 1.5, `${s.id}/${c.id}: ${back.toFixed(1)}`);
    }
  }
  assert.equal(parseQr3dMotion({ camera: "nope" }), null);
  assert.deepEqual(parseQr3dMotion({}), QR3D_MOTION_DEFAULT);
  assert.deepEqual([qr3dSize("square", "fast", "slow").frames, qr3dSize("square", "fast", "fast").frames, qr3dSize("square", "hd", "fast").frames], [120, 48, 80]);
});

test("свой логотип: контур круга, режимы, зона без модулей", () => {
  const px = new Uint8ClampedArray(256 * 256 * 4);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) if (Math.hypot(x - 127.5, y - 127.5) < 127) px.set([200, 30, 40, 255], (y * 256 + x) * 4);
  const d = alphaSdf(new Uint8Array(px), [3, 3]);
  assert.ok(Math.abs(d[64 * 128 + 64] + 3) < 0.12, "центр круга радиуса 3");
  assert.ok(Math.abs(d[64 * 128 + 127] - 1.6) < 0.15, "край поля");
  const src = describeLogo(px, 1), shape = buildQr3dLogo(src, "shape"), tile = buildQr3dLogo(src, "tile");
  assert.deepEqual([src.transparent, src.light, src.color, defaultLogoMode(src)], [true, false, "#c81e28", "shape"]);
  assert.ok(!shape.badge.tile && tile.badge.tile);
  assert.equal(shape.tex[3], 255, "прозрачное залито цветом фигуры");
  assert.equal(px[3], 0, "исходник не меняется");
  // белый логотип без фона уходит на тёмную плашку
  const white = describeLogo(px.map((v, i) => (i % 4 < 3 && v ? 255 : v)), 3);
  assert.equal(defaultLogoMode(white), "tile");
  assert.equal(buildQr3dLogo(white, "tile").badge.color, "#1b1a24");
  for (const a of [0.1, 0.5, 1, 2, 8]) for (const m of ["tile", "shape"] as const) {
    const l = buildQr3dLogo({ ...src, aspect: a }, m), [w, h] = l.badge.clear;
    // зона логотипа — не больше 13% кода 29×29: коррекция H это переживает
    assert.ok(4 * w * h < 29 * 29 * 0.13 && w <= 5.8 && h <= 5.2, `${a}/${m}: ${w.toFixed(1)}×${h.toFixed(1)}`);
    assert.ok(Math.abs(l.half[0] / l.half[1] - a) < 0.01);
  }
});
