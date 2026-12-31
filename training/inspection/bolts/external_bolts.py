"""Prepare two external fastener stress tests. Each ZIP contributes one class.

Beam: R. Correia and R. Carvalho, doi:10.17632/kg6gc5sx7y.1 (CC BY 4.0).
Screws: N. Karami, doi:10.5281/zenodo.19689558 (CC BY 4.0).
Labels approximate the visible head type. See the accompanying protocol.
"""
import argparse
import hashlib
import io
import json
import re
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

BEAM_FILE = "BEAM_BOLT_ARTICLE.v4i.yolov8.zip"
BEAM_HASH = "c267fca27282b353536b98e967ef5fa46eec752b7a530ce2fb97aff1b12a03e3"
SCREWS_HASH = "5de6dfe9f47d3b13d2c71ab60b002651b68c9aa8725eb0cbf5f594ece3d4c1c9"
BEAM = re.compile(r"(?:test|valid)/images/(IMG-2024091[12]-WA[0-9]+)_jpg\.rf\.[0-9a-f]{32}\.jpg")
SCREWS = re.compile(r"train/images/([0-9]+raw_left)_png\.rf\.[a-zA-Z0-9]+\.png")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def checked_zip(path, beam):
    source = path.read_bytes()
    expected = BEAM_HASH if beam else SCREWS_HASH
    if beam and digest(source) != expected:
        with ZipFile(io.BytesIO(source)) as outer:
            entries = [e for e in outer.infolist() if Path(e.filename).name == BEAM_FILE]
            if len(entries) != 1 or entries[0].file_size != 35172022:
                raise ValueError("Expected the original archive or the Download All ZIP")
            source = outer.read(entries[0])
    if digest(source) != expected:
        raise ValueError("Unexpected dataset SHA-256")
    return ZipFile(io.BytesIO(source))


def crops(archive, beam):
    pattern = BEAM if beam else SCREWS
    for name in sorted(archive.namelist()):
        match = pattern.fullmatch(name)
        if not match:
            continue
        frame = archive.read(name)
        image = Image.open(io.BytesIO(frame)).convert("RGB")
        w, h = image.size
        labels = Path(name.replace("/images/", "/labels/")).with_suffix(".txt").as_posix()
        for number, line in enumerate(archive.read(labels).decode().splitlines(), 1):
            category, x, y, width, height = map(float, line.split())
            if not beam and category == 0:
                continue  # Missing screw
            if category != (0 if beam else 1):
                raise ValueError("Unexpected source class")
            side = round(1.25 * max(width*w, height*h))
            left, top = round(w*x - side/2), round(h*y - side/2)
            if left < 0 or top < 0 or left+side > w or top+side > h:
                continue  # No padding on partially visible heads
            box = (left, top, left + side, top + side)
            crop = image.crop(box).resize((32, 32), Image.Resampling.BILINEAR).tobytes()
            info = dict(group=match[1], image=name, sha256=digest(frame), line=number,
                        box=box, label=int(beam), rgb_sha256=digest(crop))
            yield info, crop


def prepare(path, directory, beam):
    rows, records = [], bytearray()
    with checked_zip(path, beam) as archive:
        for info, crop in crops(archive, beam):
            records.append(info["label"])
            records.extend(crop)
            rows.append(info)
    groups = {r["group"] for r in rows}
    if (len(rows), len(groups)) != ((72, 17) if beam else (310, 81)):
        raise ValueError("Unexpected crop or source count")
    print(len(rows), "crops from", len(groups), "photos")
    if len({r["rgb_sha256"] for r in rows}) != len(rows):
        raise ValueError("Duplicate crop")
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "test32.bin").write_bytes(records)
    (directory / "groups.txt").write_text("".join(r["group"] + "\n" for r in rows))
    (directory / "manifest.json").write_text(json.dumps(rows, indent=2) + "\n")
    print("test32.bin SHA-256", digest(records))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", choices=["beam", "screws"])
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    prepare(args.archive, args.destination, args.source == "beam")
