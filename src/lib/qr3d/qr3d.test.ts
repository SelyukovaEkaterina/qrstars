import assert from "node:assert/strict";
import test from "node:test";
import { QR3D_BADGES, badgeSdf, shapeDistance } from "./badges";
import { QR3D_STYLES } from "./styles";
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
