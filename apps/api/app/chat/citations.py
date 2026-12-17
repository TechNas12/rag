"""Every [1] in an answer must point to a passage that was really sent."""

import re

NUMBERS = re.compile(r"\s?[\[【](\d{1,3}(?:\s*[,;]\s*\d{1,3})*)[\]】]")
CODE = re.compile(r"(```.*?(?:```|\Z)|`[^`\n]+`)", re.DOTALL)


def check_citations(text: str, sent: int) -> tuple[str, list[int], list[int]]:
    """The answer without false citations, the numbers it cites, and the ones taken out."""
    cited: list[int] = []
    removed: list[int] = []

    def check(match: re.Match[str]) -> str:
        numbers = [int(number) for number in re.findall(r"\d+", match[1])]
        good = [number for number in numbers if 1 <= number <= sent]
        cited.extend(number for number in good if number not in cited)
        removed.extend(n for n in numbers if n not in good and n not in removed)
        space = match[0][0] if good and match[0][0].isspace() else ""
        return space + "".join(f"[{number}]" for number in good)

    parts = CODE.split(text)  # every second part is code, where [1] means something else
    parts[::2] = [NUMBERS.sub(check, part) for part in parts[::2]]
    return "".join(parts), cited, removed


def without_citations(text: str) -> str:
    """For earlier answers, whose numbers pointed to other passages."""
    return check_citations(text, 0)[0]
