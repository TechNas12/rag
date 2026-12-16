import pytest

from app.ingestion.chunk import chunk, count_tokens
from app.ingestion.extract import Block

WORDS = "The tenant gives two months of notice in writing. "
MARATHI = "भाडेकरू दोन महिन्यांची सूचना देतो। "


def test_small_sections_under_one_heading_share_a_passage():
    blocks = [
        Block("A", ("A",), 1),
        Block("First.", ("A", "One"), 1),
        Block("Second.", ("A", "Two"), 2),
        Block("Other.", ("B",), 3),
    ]
    one, two = chunk(blocks, tokens=100, overlap=10)
    assert one.text == "A\n\nFirst.\n\nSecond."
    assert (one.heading, one.page_from, one.page_to) == (("A",), 1, 2)
    assert (two.position, two.text, two.heading, two.page_from) == (1, "Other.", ("B",), 3)


@pytest.mark.parametrize(
    "text",
    [WORDS * 200, "x" * 20_000, MARATHI * 300, "a b " * 4000 + "म" * 3000],
    ids=["sentences", "no spaces", "marathi", "mixed"],
)
def test_no_passage_is_too_long_and_nothing_is_lost(text):
    passages = chunk([Block(text)], tokens=100, overlap=0)
    assert len(passages) > 5
    assert all(count_tokens(passage.text) <= 100 for passage in passages)
    assert "".join("".join(p.text.split()) for p in passages) == "".join(text.split())


def test_passages_overlap_by_whole_sentences():
    text = "".join(f"Sentence number {n} is here. " for n in range(60))
    passages = chunk([Block(text)], tokens=60, overlap=15)
    for before, after in zip(passages, passages[1:], strict=False):
        assert after.text.split(". ")[0] in before.text
    assert all(count_tokens(passage.text) <= 60 for passage in passages)


def test_a_repeated_ending_is_not_a_passage_of_its_own():
    text = "".join(f"Sentence number {n} is here. " for n in range(30))
    passages = chunk([Block(text, ("A",)), Block("B", ("B",))], tokens=60, overlap=30)
    assert passages[-1].text == "B"
    assert "number 29" in passages[-2].text and "number 29" not in passages[-3].text
