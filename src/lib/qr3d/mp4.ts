/** Минимальный MP4: одна видеодорожка H.264 (чанки WebCodecs в формате avc), moov в начале файла. */
export type Mp4Sample = { data: Uint8Array; key: boolean; /** Номер кадра в порядке показа. */ frame: number };
type Part = Uint8Array | Part[];

const u32 = (...v: number[]) => { const b = new Uint8Array(v.length * 4), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint32(i * 4, x >>> 0)); return b; };
const u16 = (...v: number[]) => { const b = new Uint8Array(v.length * 2), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return b; };
const str = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const flat = (p: Part): Uint8Array[] => (p instanceof Uint8Array ? [p] : p.flatMap(flat));
const size = (p: Uint8Array[]) => p.reduce((n, x) => n + x.length, 0);
const box = (type: string, ...parts: Part[]): Part => { const f = flat(parts); return [u32(size(f) + 8), str(type), ...f]; };
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

export function muxMp4(o: { width: number; height: number; fps: number; avcC: Uint8Array; samples: Mp4Sample[]; loops?: number }): Uint8Array<ArrayBuffer> {
  const loops = o.loops ?? 1, n = o.samples.length, samples = Array.from({ length: loops }, (_, l) => o.samples.map((s) => ({ ...s, frame: s.frame + l * n }))).flat();
  const count = samples.length, TICK = 1000, scale = o.fps * TICK, dur = count * TICK;
  // B-кадры: сдвиг показа относительно порядка декодирования
  const delay = Math.max(0, ...samples.map((s, i) => i - s.frame)), ordered = samples.every((s, i) => s.frame === i);
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const ftyp = box("ftyp", str("isom"), u32(512), str("isomiso2avc1mp41"));
  const moov = (offset: number) => box("moov",
    box("mvhd", u32(0, 0, 0, scale, dur, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, 2)),
    box("trak",
      box("tkhd", u32(3, 0, 0, 1, 0, dur, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(o.width << 16, o.height << 16)),
      delay ? box("edts", box("elst", u32(0, 1, dur, delay * TICK, 0x10000))) : [],
      box("mdia",
        box("mdhd", u32(0, 0, 0, scale, dur), u16(0x55c4, 0)),
        box("hdlr", u32(0, 0), str("vide"), u32(0, 0, 0), str("QrStars\0")),
        box("minf",
          box("vmhd", u32(1, 0, 0)), box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
          box("stbl",
            box("stsd", u32(0, 1), box("avc1", u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(o.width, o.height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
              box("avcC", o.avcC), box("colr", str("nclx"), u16(1, 1, 1), new Uint8Array(1)))),
            box("stts", u32(0, 1, count, TICK)),
            ordered ? [] : box("ctts", u32(0, count), ...samples.map((s, i) => u32(1, (s.frame - i + delay) * TICK))),
            box("stss", u32(0, keys.length, ...keys)),
            box("stsc", u32(0, 1, 1, count, 1)),
            box("stsz", u32(0, 0, count), ...samples.map((s) => u32(s.data.length))),
            box("stco", u32(0, 1, offset)))))));
  const headLen = size(flat([ftyp, moov(0)])) + 8, body = samples.map((s) => s.data);
  const all = [...flat([ftyp, moov(headLen)]), u32(size(body) + 8), str("mdat"), ...body];
  const out = new Uint8Array(size(all)); let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
