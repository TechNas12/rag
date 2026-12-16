import pytest

from app.crypto import CannotOpen, KeyBox

SECRET = "provider-key-for-tests"


def test_a_sealed_text_opens_again():
    box = KeyBox("11" * 32)
    sealed = box.seal(SECRET, b"one")
    assert SECRET.encode() not in sealed
    assert box.open(sealed, b"one") == SECRET


def test_sealing_twice_gives_different_bytes():
    box = KeyBox("11" * 32)
    assert box.seal(SECRET, b"one") != box.seal(SECRET, b"one")


@pytest.mark.parametrize("case", ["other row", "other master key", "changed", "too short"])
def test_anything_else_does_not_open(case):
    box = KeyBox("11" * 32)
    sealed = box.seal(SECRET, b"one")
    context = b"one"
    if case == "other row":
        context = b"two"
    elif case == "other master key":
        box = KeyBox("22" * 32)
    elif case == "changed":
        sealed = sealed[:-1] + bytes([sealed[-1] ^ 1])
    else:
        sealed = b"abc"
    with pytest.raises(CannotOpen):
        box.open(sealed, context)
