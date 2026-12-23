// Проверка чтения QR декодером Apple Vision: vision файл.png ... → «файл<TAB>текст»
import Foundation
import Vision
for f in CommandLine.arguments.dropFirst() {
  let r = VNDetectBarcodesRequest(); r.symbologies = [.qr]
  try? VNImageRequestHandler(url: URL(fileURLWithPath: f)).perform([r])
  print("\(f)\t\(r.results?.first?.payloadStringValue ?? "-")")
}
