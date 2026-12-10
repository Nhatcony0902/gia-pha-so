"""
API nhận diện khuôn mặt cho backend Gia Phả Số.

- POST /detect: thân yêu cầu là bytes của ảnh (JPEG, PNG, WebP...). Trả về các khuôn mặt từ trái
  sang phải: khung theo tỉ lệ 0..1, điểm phát hiện và embedding 512 chiều đã chuẩn hóa L2.
- GET /health: model đã sẵn sàng chưa.

Service không tự tải ảnh từ URL: backend tải và gửi bytes, nên service không cần ra Internet.
"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from .engine import EMBEDDING_SIZE, MODEL_NAME, Engine, InvalidImage

MAX_BYTES = int(os.environ.get("FACE_MAX_BYTES", str(20 * 1024 * 1024)))

engine = Engine()


@asynccontextmanager
async def lifespan(_: FastAPI):
    await run_in_threadpool(engine.load)
    yield


app = FastAPI(title="face-service", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


def error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"code": code, "message": message})


@app.get("/health")
def health():
    if not engine.ready:
        return error(503, "MODEL_NOT_READY", "Model chưa sẵn sàng")
    return {"status": "ok", "model": MODEL_NAME, "embeddingSize": EMBEDDING_SIZE}


@app.post("/detect")
async def detect(request: Request):
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_BYTES:
        return error(413, "IMAGE_TOO_LARGE", "Ảnh quá lớn")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_BYTES:
            return error(413, "IMAGE_TOO_LARGE", "Ảnh quá lớn")
    if not data:
        return error(400, "IMAGE_REQUIRED", "Thiếu ảnh")
    try:
        return await run_in_threadpool(engine.detect, bytes(data))
    except InvalidImage as exc:
        return error(400, "INVALID_IMAGE", str(exc))
