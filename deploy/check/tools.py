"""Argon2 and OCR timings for the server check."""
import subprocess
import sys
import time


def argon2() -> None:
    from argon2 import PasswordHasher

    hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
    started = time.perf_counter()
    hasher.hash("correct horse battery")
    print(f"ARGON2_MS={(time.perf_counter() - started) * 1000:.0f}")


def ocr() -> None:
    from PIL import Image, ImageDraw, ImageFont

    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 44)
    line = "The tenant shall give ninety days written notice before leaving."
    pages = []
    for number in range(1, 4):
        page = Image.new("L", (2550, 3300), 255)
        draw = ImageDraw.Draw(page)
        for row in range(45):
            draw.text((250, 200 + row * 64), f"{number}.{row} {line}", font=font, fill=0)
        pages.append(page)
    pages[0].save("/tmp/scan.pdf", save_all=True, append_images=pages[1:], resolution=300)
    started = time.perf_counter()
    subprocess.run(
        ["ocrmypdf", "--jobs", "1", "--output-type", "pdf", "--sidecar", "/tmp/out.txt",
         "/tmp/scan.pdf", "/tmp/out.pdf"],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    print(f"OCR_SECONDS_PER_PAGE={(time.perf_counter() - started) / 3:.1f}")
    with open("/tmp/out.txt", encoding="utf-8") as text:
        print(f"OCR_LINES_FOUND={text.read().count('ninety days')}")


{"argon2": argon2, "ocr": ocr}[sys.argv[1]]()
