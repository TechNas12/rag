import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse

from app.auth.deps import CurrentUser
from app.db import Db
from app.documents import service
from app.documents.files import PART_SIZE, Files
from app.documents.schemas import DocumentIn, DocumentOut, FinishedOut, UploadOut
from app.errors import AppError
from app.spaces.service import get_space

router = APIRouter(prefix="/api", tags=["documents"])


def get_files(request: Request) -> Files:
    return request.app.state.files


FilesDep = Annotated[Files, Depends(get_files)]


@router.get("/spaces/{space_id}/documents")
async def list_documents(space_id: uuid.UUID, user: CurrentUser, db: Db) -> list[DocumentOut]:
    await get_space(db, user.id, space_id)
    return await service.all_documents(db, space_id)


@router.post("/spaces/{space_id}/rebuild", status_code=204)
async def rebuild_documents(space_id: uuid.UUID, user: CurrentUser, db: Db) -> None:
    await service.rebuild(db, user.id, space_id)


@router.post("/spaces/{space_id}/documents", status_code=201)
async def start_upload(
    space_id: uuid.UUID,
    body: DocumentIn,
    user: CurrentUser,
    request: Request,
    db: Db,
    files: FilesDep,
) -> UploadOut:
    settings = request.app.state.settings
    document = await service.start(db, user.id, space_id, body, files, settings)
    return UploadOut(id=document.id, part_size=PART_SIZE, received=0)


@router.get("/documents/{document_id}/upload")
async def upload_progress(
    document_id: uuid.UUID, user: CurrentUser, db: Db, files: FilesDep
) -> UploadOut:
    service.uploading(await service.get_document(db, user.id, document_id))
    return UploadOut(id=document_id, part_size=PART_SIZE, received=files.received(document_id))


@router.put("/documents/{document_id}/upload")
async def add_part(
    document_id: uuid.UUID,
    offset: Annotated[int, Query(ge=0)],
    user: CurrentUser,
    request: Request,
    db: Db,
    files: FilesDep,
) -> UploadOut:
    service.uploading(await service.get_document(db, user.id, document_id))
    user_id = user.id
    await db.commit()  # gives the database connection back while the part arrives
    part = bytearray()
    async for piece in request.stream():
        part += piece
        if len(part) > PART_SIZE:
            raise AppError("part_too_large", "Send the file in smaller parts.", 413)
    received = await service.add_part(db, user_id, document_id, offset, bytes(part), files)
    return UploadOut(id=document_id, part_size=PART_SIZE, received=received)


@router.post("/documents/{document_id}/finish")
async def finish_upload(
    document_id: uuid.UUID, user: CurrentUser, db: Db, files: FilesDep
) -> FinishedOut:
    document, already_there = await service.finish(db, user.id, document_id, files)
    [out] = await service.to_out(db, document.space_id, [document])
    return FinishedOut(document=out, already_there=already_there)


@router.post("/documents/{document_id}/retry")
async def retry_document(document_id: uuid.UUID, user: CurrentUser, db: Db) -> DocumentOut:
    document = await service.retry(db, user.id, document_id)
    return (await service.to_out(db, document.space_id, [document]))[0]


@router.get("/documents/{document_id}/file", response_class=FileResponse)
async def download(
    document_id: uuid.UUID, user: CurrentUser, db: Db, files: FilesDep
) -> FileResponse:
    document = await service.get_document(db, user.id, document_id)
    name, pdf = document.name, document.kind == "pdf"
    await db.close()  # so a slow download doesn't hold a database connection
    if not files.path(document_id).exists():
        raise AppError("not_found", "This file is no longer on the server.", 404)
    return FileResponse(
        files.path(document_id),
        filename=name,
        # Only a PDF opens in the browser. A web page from here could act as the person.
        media_type="application/pdf" if pdf else "application/octet-stream",
        content_disposition_type="inline" if pdf else "attachment",
    )


@router.delete("/documents/{document_id}", status_code=204)
async def delete_document(
    document_id: uuid.UUID, user: CurrentUser, db: Db, files: FilesDep
) -> None:
    await service.discard(db, await service.get_document(db, user.id, document_id), files)
