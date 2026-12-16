"""Turns a file into blocks of text that remember their heading and page."""

import re
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

MAX_CHARACTERS = 20_000_000
BROKEN = "This file is damaged or too complex to read."


class CannotRead(Exception):
    """The message is shown to the person."""


@dataclass(frozen=True)
class Block:
    text: str
    heading: tuple[str, ...] = ()
    page: int | None = None


def clean(text: str) -> str:
    """Drops characters that Postgres or JSON can't hold, and tidies the spaces."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    # pdfium marks a word broken over two lines with these.
    text = re.sub("[￾\u0002]\n?", "", text)
    text = re.sub("[\x00-\x08\x0b-\x1f\ud800-\udfff﻿​]", "", text)
    text = re.sub(r"[ \t ]+", " ", text)
    return re.sub(r" ?\n ?", "\n", re.sub(r"\n\s*\n\s*", "\n\n", text)).strip()


def under(path: tuple[str, ...], level: int, title: str) -> tuple[str, ...]:
    """The path of a heading that follows `path`, where level 1 is the outermost."""
    return (*path[: level - 1], title[:200])


def read_pdf(path: Path) -> Iterator[Block]:
    import pypdfium2 as pdfium

    try:
        pdf = pdfium.PdfDocument(path)
    except pdfium.PdfiumError as error:
        if "password" in str(error).lower():
            raise CannotRead("This PDF is locked with a password. Add an unlocked copy.") from error
        raise CannotRead(BROKEN) from error
    starts: dict[int, tuple[str, ...]] = {}
    heading: tuple[str, ...] = ()
    for entry in pdf.get_toc(max_depth=6):
        target = entry.get_dest()
        title = clean(entry.get_title())
        if target is not None and target.get_index() is not None and title:
            heading = under(heading, entry.level + 1, title)
            starts[target.get_index()] = heading
    heading = ()
    for number in range(len(pdf)):
        heading = starts.get(number, heading)
        page = pdf[number]
        text = page.get_textpage().get_text_bounded()
        page.close()
        yield Block(text, heading, number + 1)


def read_docx(path: Path) -> Iterator[Block]:
    import docx
    from docx.table import Table

    heading: tuple[str, ...] = ()
    for part in docx.Document(str(path)).iter_inner_content():
        if isinstance(part, Table):
            rows = []
            for row in part.rows:
                cells = list(dict.fromkeys(cell.text.strip() for cell in row.cells))
                rows.append(" | ".join(cell for cell in cells if cell))
            yield Block("\n".join(rows), heading)
            continue
        style = (part.style.name if part.style else "") or ""
        level = re.fullmatch(r"[Hh]eading ([1-9])", style)
        if part.text.strip() and (level or style == "Title"):
            heading = under(heading, int(level[1]) if level else 1, clean(part.text))
        yield Block(part.text, heading)


SKIP = {"script", "style", "noscript", "template", "head", "svg", "iframe", "object"}
INLINE = {
    "a", "abbr", "b", "bdi", "bdo", "cite", "code", "data", "del", "dfn", "em", "font", "i", "ins",
    "kbd", "label", "mark", "q", "s", "samp", "small", "span", "strong", "sub", "sup", "time", "u",
    "var", "wbr",
}  # fmt: skip


def read_html(source: bytes | str) -> Iterator[Block]:
    from bs4 import BeautifulSoup
    from bs4.element import NavigableString, PreformattedString, Tag

    page = BeautifulSoup(source, "lxml")
    heading: tuple[str, ...] = ()
    line: list[str] = []

    def hidden(tag: Tag) -> bool:
        style = str(tag.get("style", "")).replace(" ", "").lower()
        return (
            tag.name in SKIP
            or tag.has_attr("hidden")
            or tag.get("aria-hidden") == "true"
            or "display:none" in style
            or "visibility:hidden" in style
        )

    def flush() -> Iterator[Block]:
        text = "".join(line)
        line.clear()
        if text.strip():
            yield Block(text, heading)

    def walk(tag: Tag) -> Iterator[Block]:
        nonlocal heading
        for child in tag.children:
            if isinstance(child, PreformattedString):  # comments and the like
                continue
            if isinstance(child, NavigableString):
                kept = tag.name == "pre" or tag.find_parent("pre")
                line.append(str(child) if kept else re.sub(r"\s+", " ", child))
            elif not isinstance(child, Tag) or hidden(child):
                continue
            elif child.name == "br":
                line.append("\n")
            elif child.name in ("td", "th"):
                yield from walk(child)
                line.append(" | ")
            elif child.name in INLINE:
                yield from walk(child)
            else:
                yield from flush()
                if re.fullmatch("h[1-6]", child.name) and child.get_text(strip=True):
                    title = clean(re.sub(r"\s+", " ", child.get_text()))
                    heading = under(heading, int(child.name[1]), title)
                yield from walk(child)
                yield from flush()

    yield from walk(page)
    yield from flush()


def decode(raw: bytes) -> str:
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return raw.decode("utf-16", "replace")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252", "replace")


def read_markdown(path: Path) -> Iterator[Block]:
    from markdown_it import MarkdownIt

    text = re.sub(r"\A---\n.*?\n---\n", "", decode(path.read_bytes()), flags=re.DOTALL)
    yield from read_html(MarkdownIt("commonmark").enable("table").render(text))


def blocks_of(path: Path, kind: str) -> Iterator[Block]:
    if kind == "pdf":
        return read_pdf(path)
    if kind == "docx":
        return read_docx(path)
    if kind == "html":
        return read_html(path.read_bytes())
    if kind == "md":
        return read_markdown(path)
    return iter([Block(decode(path.read_bytes()))])


def extract(path: Path, kind: str) -> list[Block]:
    found: list[Block] = []
    size = 0
    for block in blocks_of(path, kind):
        text = clean(block.text)
        size += len(text)
        if size > MAX_CHARACTERS:
            raise CannotRead("This file has too much text. Split it into smaller files.")
        if text:
            found.append(Block(text, block.heading, block.page))
    if not any(character.isalnum() for block in found for character in block.text):
        raise CannotRead(
            "This PDF has no text in it, only pictures. Scans can't be added yet."
            if kind == "pdf"
            else "There is no text in this file."
        )
    return found
