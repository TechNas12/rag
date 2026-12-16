"""Where uploaded files live. They are named by id, never by the name a person gave."""

import hashlib
import shutil
import uuid
import zipfile
from pathlib import Path

from app.errors import AppError

PART_SIZE = 8 * 1024 * 1024


class Files:
    def __init__(self, data_dir: Path) -> None:
        self.folder = data_dir / "files"
        self.folder.mkdir(parents=True, exist_ok=True)

    def path(self, document_id: uuid.UUID) -> Path:
        return self.folder / str(document_id)

    def received(self, document_id: uuid.UUID) -> int:
        path = self.path(document_id)
        return path.stat().st_size if path.exists() else 0

    def append(self, document_id: uuid.UUID, part: bytes) -> None:
        with self.path(document_id).open("ab") as file:
            file.write(part)

    def remove(self, document_id: uuid.UUID) -> None:
        self.path(document_id).unlink(missing_ok=True)

    def free_bytes(self) -> int:
        return shutil.disk_usage(self.folder).free

    def sha256(self, document_id: uuid.UUID) -> str:
        with self.path(document_id).open("rb") as file:
            return hashlib.file_digest(file, "sha256").hexdigest()


def check_content(path: Path, kind: str) -> None:
    """Refuses a file that isn't what its name says."""
    with path.open("rb") as file:
        start = file.read(4096)
    if kind == "pdf":
        fits = b"%PDF-" in start[:1024]
    elif kind == "docx":
        try:
            with zipfile.ZipFile(path) as parts:
                fits = "word/document.xml" in parts.namelist()
        except (zipfile.BadZipFile, OSError):
            fits = False
    else:
        fits = b"\x00" not in start or start.startswith((b"\xff\xfe", b"\xfe\xff"))
    if not fits:
        raise AppError(
            "wrong_content",
            f"This file isn't really a {kind.upper()} file, or it is damaged.",
            422,
        )
