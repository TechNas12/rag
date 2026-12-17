"""Small real files, made here so that no binary files are kept in the repository."""

import io

import docx


def make_pdf(pages: list[str], outline: list[tuple[str, int]] = (), locked: bool = False) -> bytes:
    objects: list[str] = []

    def add(body: str) -> int:
        objects.append(body)
        return len(objects)

    catalog, tree, font = add(""), add(""), add("<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>")
    numbers = []
    for page in pages:
        lines = "".join(f"({line}) Tj 0 -14 Td " for line in page.split("\n") if line)
        content = f"BT /F1 12 Tf 50 740 Td {lines}ET"
        stream = add(f"<</Length {len(content)}>>stream\n{content}\nendstream")
        numbers.append(
            add(
                f"<</Type/Page/Parent {tree} 0 R/MediaBox[0 0 612 792]/Contents {stream} 0 R"
                f"/Resources<</Font<</F1 {font} 0 R>>>>>>"
            )
        )
    kids = " ".join(f"{number} 0 R" for number in numbers)
    objects[tree - 1] = f"<</Type/Pages/Count {len(pages)}/Kids[{kids}]>>"
    objects[catalog - 1] = f"<</Type/Catalog/Pages {tree} 0 R"
    if outline:
        top = add("")
        first = len(objects) + 1
        for place, (title, page) in enumerate(outline):
            following = f"/Next {first + place + 1} 0 R" if place + 1 < len(outline) else ""
            add(f"<</Title({title})/Parent {top} 0 R/Dest[{numbers[page]} 0 R/Fit]{following}>>")
        objects[top - 1] = f"<</First {first} 0 R/Last {len(objects)} 0 R/Count {len(outline)}>>"
        objects[catalog - 1] += f"/Outlines {top} 0 R"
    objects[catalog - 1] += ">>"
    extra = ""
    if locked:
        secret = "00" * 32
        number = add(f"<</Filter/Standard/V 1/R 2/Length 40/P -4/O<{secret}>/U<{secret}>>>")
        extra = f"/Encrypt {number} 0 R/ID[<00><00>]"
    out, places = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, 1):
        places.append(len(out))
        out += f"{number} 0 obj\n{body}\nendobj\n".encode("latin-1")
    table = "".join(f"{place:010d} 00000 n \n" for place in places)
    size = len(objects) + 1
    end = f"xref\n0 {size}\n0000000000 65535 f \n{table}trailer\n"
    end += f"<</Size {size}/Root {catalog} 0 R{extra}>>\nstartxref\n{len(out)}\n%%EOF"
    return out + end.encode()


def make_docx(parts: list[tuple[str, str]], table: list[list[str]] = ()) -> bytes:
    """`parts` are (style, text), such as ("Heading 1", "Notice")."""
    document = docx.Document()
    for style, text in parts:
        document.add_paragraph(text, style=style)
    if table:
        grid = document.add_table(rows=0, cols=len(table[0]))
        for row in table:
            for cell, text in zip(grid.add_row().cells, row, strict=True):
                cell.text = text
    file = io.BytesIO()
    document.save(file)
    return file.getvalue()
