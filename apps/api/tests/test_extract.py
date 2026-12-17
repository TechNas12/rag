import asyncio
import os

import pytest

from app.ingestion.extract import CannotRead, extract
from app.ingestion.reader import read_safely
from tests.samples import make_docx, make_pdf


@pytest.fixture
def read(tmp_path):
    def run(content: bytes, kind: str):
        path = tmp_path / "file"
        path.write_bytes(content)
        return extract(path, kind)

    return run


def seen(blocks):
    return [(block.text, block.heading) for block in blocks]


def test_pdf_keeps_pages_and_outline(read):
    pdf = make_pdf(["Hello there", "Give two months", "More"], [("Intro", 0), ("Notice", 1)])
    blocks = read(pdf, "pdf")
    assert [(b.text, b.heading, b.page) for b in blocks] == [
        ("Hello there", ("Intro",), 1),
        ("Give two months", ("Notice",), 2),
        ("More", ("Notice",), 3),
    ]


def test_docx_keeps_headings_and_tables(read):
    parts = [
        ("Heading 1", "Lease"),
        ("Normal", "Rent is due monthly."),
        ("Heading 2", "Notice"),
        ("Normal", "Two months."),
        ("Heading 1", "Annex"),
    ]
    assert seen(read(make_docx(parts, [["Item", "Cost"], ["Rent", "900"]]), "docx")) == [
        ("Lease", ("Lease",)),
        ("Rent is due monthly.", ("Lease",)),
        ("Notice", ("Lease", "Notice")),
        ("Two months.", ("Lease", "Notice")),
        ("Annex", ("Annex",)),
        ("Item | Cost\nRent | 900", ("Annex",)),
    ]


def test_markdown_keeps_headings_lists_and_code(read):
    text = "---\ntitle: x\n---\n# One\nSome *marked* text.\n\n- a\n- b\n\n"
    text += "## Two\n```\nx = [1]\ny\n```\n"
    assert seen(read(text.encode(), "md")) == [
        ("One", ("One",)),
        ("Some marked text.", ("One",)),
        ("a", ("One",)),
        ("b", ("One",)),
        ("Two", ("One", "Two")),
        ("x = [1]\ny", ("One", "Two")),
    ]


def test_html_leaves_out_what_a_reader_would_not_see(read):
    page = """<html><head><title>T</title><style>p{}</style></head><body><h1>Top <b>one</b></h1>
    <script>steal()</script><p hidden>no</p><p style="display: none">no</p><!-- no -->
    <p>Seen <a href="#">here</a>.</p><div>Loose<br>lines</div>
    <table><tr><td>a</td><td>b</td></tr></table></body></html>"""
    assert seen(read(page.encode(), "html")) == [
        ("Top one", ("Top one",)),
        ("Seen here.", ("Top one",)),
        ("Loose\nlines", ("Top one",)),
        ("a | b |", ("Top one",)),
    ]


@pytest.mark.parametrize(
    ("raw", "text"),
    [
        ("नमस्कार".encode(), "नमस्कार"),
        (b"\xef\xbb\xbfhi", "hi"),
        ("héllo".encode("utf-16"), "héllo"),
        ("café".encode("cp1252"), "café"),
        (b"a\x00b\r\nc", "ab\nc"),
    ],
)
def test_text_in_any_common_encoding(read, raw, text):
    assert read(raw, "txt")[0].text == text


@pytest.mark.parametrize(
    ("content", "kind", "words"),
    [
        (make_pdf(["", ""]), "pdf", "only pictures"),
        (make_pdf(["secret"], locked=True), "pdf", "password"),
        (b"%PDF-1.4 rubbish", "pdf", "damaged"),
        (make_docx([]), "docx", "no text"),
        (b"  \n \n", "txt", "no text"),
    ],
    ids=["scan", "locked", "broken", "empty", "blank"],
)
def test_unreadable_files_say_why(read, content, kind, words):
    with pytest.raises(CannotRead, match=words):
        read(content, kind)


async def test_reading_happens_in_a_limited_process(tmp_path):
    path = tmp_path / "file"
    path.write_bytes(make_docx([("Heading 1", "Hi"), ("Normal", "There")]))
    assert seen(await read_safely(path, "docx")) == [("Hi", ("Hi",)), ("There", ("Hi",))]
    with pytest.raises(CannotRead, match="too long"):
        await read_safely(path, "docx", seconds=0.01)
    path.write_bytes(b"PK broken")
    with pytest.raises(CannotRead, match="damaged"):
        await read_safely(path, "docx")
    path.write_bytes(b"word " * 30_000_000)
    with pytest.raises(CannotRead, match="damaged or too complex"):
        await read_safely(path, "txt", memory=200 * 1024 * 1024)


async def test_the_reader_gets_no_secrets(tmp_path, monkeypatch):
    given = {}
    real = asyncio.create_subprocess_exec

    async def spy(*args, **options):
        given.update(options["env"])
        return await real(*args, **options)

    monkeypatch.setattr(asyncio, "create_subprocess_exec", spy)
    path = tmp_path / "file"
    path.write_bytes(b"hello")
    await read_safely(path, "txt")
    assert "DATABASE_URL" in os.environ and "DATABASE_URL" not in given
