import Foundation
import Vision
import ImageIO

// Second, independent OCR observation. All processing stays on the runner.
// Confidence scales differ from PP-OCR and are checked separately by the host.
do {
    guard CommandLine.arguments.count == 2,
          let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw NSError(domain: "ImageOCR", code: 1)
    }
    let height = image.height, width = image.width
    guard width >= 64, height >= 64, width <= 5000, height <= 40000, width * height <= 40_000_000 else {
        throw NSError(domain: "ImageOCR", code: 2)
    }
    var lines: [[String: Any]] = []
    for top in stride(from: 0, to: height, by: 1300) {
        let cropHeight = min(1500, height - top)
        guard let crop = image.cropping(to: CGRect(x: 0, y: top, width: width, height: cropHeight)) else { continue }
        let request = VNRecognizeTextRequest()
        request.revision = VNRecognizeTextRequestRevision3
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["zh-Hans", "en-US"]
        request.usesLanguageCorrection = true
        request.usesCPUOnly = true
        try VNImageRequestHandler(cgImage: crop, options: [:]).perform([request])
        for observation in request.results ?? [] {
            guard let candidate = observation.topCandidates(1).first else { continue }
            let box = observation.boundingBox
            let left = box.minX * Double(width), right = box.maxX * Double(width)
            let y1 = Double(top) + (1 - box.maxY) * Double(cropHeight)
            let y2 = Double(top) + (1 - box.minY) * Double(cropHeight)
            lines.append(["text": candidate.string, "confidence": candidate.confidence,
                          "box": [[left, y1], [right, y1], [right, y2], [left, y2]]])
        }
    }
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: ["engine": "apple-vision", "lines": lines], options: [.sortedKeys]))
} catch {
    FileHandle.standardError.write(Data("Image text recognition failed\n".utf8))
    exit(1)
}
