// Ролик без очереди: npx tsx render.mts <файл.mp4> <стиль> <значок> [square|vertical] [fast|hd] [studio|green] [циклы] [текст]
import { renderVideo } from "./lib.mts";
const [file, style, badge, format = "square", quality = "fast", background = "studio", loops = "1", text = "https://qrstars.ru"] = process.argv.slice(2);
const t0 = Date.now();
const speed = await renderVideo({ text, style, badge, format, quality, background, loops: +loops }, file);
console.log(file, `${((Date.now() - t0) / 1000).toFixed(1)} с, ${Math.round(speed)} лучей/мс`);
process.exit(0);
