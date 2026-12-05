"""Bounded, offline Chinese OCR. Return observations, never calendar facts.

PP-OCRv4 weights ship in the pinned RapidOCR wheel. No remote model/API calls.
Tiles preserve small text in long announcements; original coordinates keep
columns and section boundaries available to the host's agreement checks.
"""
import json
import sys
import time

import cv2
import numpy as np
from PIL import Image
from rapidocr_onnxruntime import RapidOCR


def read_image(filename):
    with Image.open(filename) as image:
        width, height = image.size
        if width < 64 or height < 64 or width > 5000 or height > 40000 or width * height > 40000000:
            raise ValueError("Image dimensions exceed OCR limits")
        if image.format not in ("JPEG", "PNG", "WEBP"):
            raise ValueError("Unsupported image format")
        original = cv2.cvtColor(np.array(image.convert("RGB")), cv2.COLOR_RGB2BGR)
    engine = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1, det_limit_side_len=1536)
    variants = [original]
    passes = []
    for variant in variants:
        lines = []
        for top in range(0, height, 1300):
            result, _ = engine(variant[top:min(top + 1500, height)])
            for box, text, score in result or []:
                lines.append({"text": text, "confidence": float(score),
                              "box": [[round(float(x), 1), round(float(y + top), 1)] for x, y in box]})
        passes.append({"engine": "rapidocr", "lines": lines})
    return {"engine": "rapidocr-onnxruntime/1.4.4-ppocrv4", "width": width, "height": height, "passes": passes}


if __name__ == "__main__":
    started = time.monotonic()
    result = read_image(sys.argv[1])
    result["seconds"] = round(time.monotonic() - started, 2)
    print(json.dumps(result, ensure_ascii=False))
