import secrets

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

NONCE = 12


class CannotOpen(Exception):
    """Sealed with another master key, moved to another row, or damaged."""


class KeyBox:
    """Encrypts provider keys. `context` ties each one to its row."""

    def __init__(self, master_key: str) -> None:
        self._cipher = AESGCM(bytes.fromhex(master_key))

    def seal(self, text: str, context: bytes) -> bytes:
        nonce = secrets.token_bytes(NONCE)
        return nonce + self._cipher.encrypt(nonce, text.encode(), context)

    def open(self, sealed: bytes, context: bytes) -> str:
        try:
            return self._cipher.decrypt(sealed[:NONCE], sealed[NONCE:], context).decode()
        except (InvalidTag, ValueError) as error:
            raise CannotOpen from error
