"""Bounded, offline Chinese OCR. Return observations, never calendar facts.

PP-OCRv4 weights ship in the pinned RapidOCR wheel. No remote model/API calls.
Tiles preserve small text in long announcements; original coordinates keep
columns and section boundaries available to the host's agreement checks.
"""
import json
import re
import sys
import time

import cv2
import numpy as np
from PIL import Image
from rapidocr_onnxruntime import RapidOCR


def load_image(filename):
    with Image.open(filename) as image:
        width, height = image.size
        if width < 64 or height < 64 or width > 5000 or height > 40000 or width * height > 40000000:
            raise ValueError("Image dimensions exceed OCR limits")
        if image.format not in ("JPEG", "PNG", "WEBP"):
            raise ValueError("Unsupported image format")
        original = cv2.cvtColor(np.array(image.convert("RGB")), cv2.COLOR_RGB2BGR)
    return original, width, height


def refine_headings(original, lines, engine):
    # Re-read uncertain complete headings at their original coordinates. Long
    # image detection can shrink glyphs or merge a section number with its title.
    # Retain both observations; only the independent Vision pass may confirm one.
    refined = []
    for line in lines:
        text = line['text']
        if not (0.70 <= line['confidence'] < 0.97 and len(text) <= 65
                and re.search(r'[「【\[].{2,45}[」】\]J|].{2,20}$', text)
                and not re.search(r'[，。:：]', text)):
            continue
        box = np.array(line['box'], dtype=np.float32)
        if box.shape != (4, 2) or not np.isfinite(box).all():
            continue
        if box.min() < 0 or (box[:, 0] > original.shape[1]).any() or (box[:, 1] > original.shape[0]).any():
            continue
        crop = engine.get_crop_img_list(original, [box])[0]
        result, _ = engine.text_rec([crop])
        for text, confidence in result or []:
            refined.append({'text': text, 'confidence': float(confidence), 'box': line['box']})
        if len(refined) >= 32:
            break
    return refined


def read_image(filename, observation_file=None):
    original, width, height = load_image(filename)
    engine = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1, det_limit_side_len=1536)
    if observation_file:
        with open(observation_file) as source:
            observation = json.load(source)
        return {'refinements': refine_headings(original, observation['passes'][0]['lines'], engine)}
    variants = [original]
    passes = []
    for variant in variants:
        lines = []
        for top in range(0, height, 1300):
            result, _ = engine(variant[top:min(top + 1500, height)])
            for box, text, score in result or []:
                lines.append({"text": text, "confidence": float(score),
                              "box": [[round(float(x), 1), round(float(y + top), 1)] for x, y in box]})
        passes.append({"engine": "rapidocr", "lines": lines, "refinements": refine_headings(original, lines, engine)})
    return {"engine": "rapidocr-onnxruntime/1.4.4-ppocrv4", "width": width, "height": height, "passes": passes}


if __name__ == "__main__":
    started = time.monotonic()
    result = read_image(sys.argv[1], sys.argv[2] if len(sys.argv) == 3 else None)
    result["seconds"] = round(time.monotonic() - started, 2)
    print(json.dumps(result, ensure_ascii=False))
