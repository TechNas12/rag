"""Splits a document into passages along its headings."""

import re
from dataclasses import dataclass

from app.ingestion.extract import Block


@dataclass(frozen=True)
class Passage:
    position: int
    text: str
    heading: tuple[str, ...]
    page_from: int | None
    page_to: int | None


@dataclass(frozen=True)
class Piece:
    text: str
    size: float
    block: Block


def count_tokens(text: str) -> float:
    """An estimate. Exact counts differ by provider, and other scripts use more than Latin."""
    latin = sum(1 for character in text if character < "ɐ")
    return latin / 4 + (len(text) - latin) / 1.5


# A sentence, or a line, with the spaces after it. "।" ends a sentence in Hindi and Marathi.
SENTENCE = re.compile(r".+?(?:[.!?।。！？]+[\"'”’)]*\s+|\n+|\Z)", re.DOTALL)  # noqa: RUF001


def pieces_of(block: Block, limit: float) -> list[Piece]:
    """Sentences. One that is too long is cut at a space, or anywhere if it has none."""
    found = []
    for sentence in SENTENCE.findall(block.text):
        while (size := count_tokens(sentence)) > limit:
            cut = max(1, int(len(sentence) * limit / size * 0.95))
            while cut > 1 and count_tokens(sentence[:cut]) > limit:  # unevenly mixed scripts
                cut = max(1, cut * 3 // 4)
            space = sentence.rfind(" ", cut // 2, cut)
            cut = space + 1 if space > 0 else cut
            found.append(Piece(sentence[:cut], count_tokens(sentence[:cut]), block))
            sentence = sentence[cut:]
        found.append(Piece(sentence, size, block))
    if found:  # blocks are paragraphs, so they are kept apart
        last = found[-1]
        found[-1] = Piece(last.text.rstrip() + "\n\n", last.size, block)
    return found


def shared_heading(pieces: list[Piece]) -> tuple[str, ...]:
    shared = pieces[0].block.heading
    for piece in pieces:
        same = 0
        for one, other in zip(shared, piece.block.heading, strict=False):
            if one != other:
                break
            same += 1
        shared = shared[:same]
    return shared


def chunk(blocks: list[Block], *, tokens: int, overlap: int) -> list[Passage]:
    passages: list[Passage] = []
    current: list[Piece] = []
    filled = 0.0
    fresh = False  # whether `current` holds anything besides the repeated ending

    def close() -> None:
        text = "".join(piece.text for piece in current).strip()
        if fresh and text:
            pages = [piece.block.page for piece in current if piece.block.page]
            first, last = min(pages, default=None), max(pages, default=None)
            heading = shared_heading(current)
            passages.append(Passage(len(passages), text, heading, first, last))

    def ending() -> list[Piece]:
        kept: list[Piece] = []
        size = 0.0
        for piece in reversed(current):
            size += piece.size
            if size > overlap:
                break
            kept.insert(0, piece)
        return kept

    for block in blocks:
        if current and block.heading[:1] != current[-1].block.heading[:1]:
            close()
            current, filled, fresh = [], 0.0, False
        for piece in pieces_of(block, tokens):
            if fresh and filled + piece.size > tokens:
                close()
                current, fresh = ending(), False
                filled = sum(one.size for one in current)
                while current and filled + piece.size > tokens:
                    filled -= current.pop(0).size
            current.append(piece)
            filled += piece.size
            fresh = True
    close()
    return passages
