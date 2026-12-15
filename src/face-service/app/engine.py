"""Phát hiện khuôn mặt và tính embedding bằng InsightFace (bộ model buffalo_l, chạy CPU)."""

from __future__ import annotations

import io
import os
import threading
from typing import Any

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

MODEL_NAME = os.environ.get("FACE_MODEL", "buffalo_l")
MODEL_ROOT = os.environ.get("FACE_MODEL_ROOT", os.path.expanduser("~/.insightface"))
EMBEDDING_SIZE = 512
DET_SIZE = 640
# Ảnh lớn hơn được thu nhỏ trước khi phát hiện: detector chạy ở 640 px nên không mất độ chính xác
# đáng kể, mà giảm thời gian giải mã và bộ nhớ.
MAX_SIDE = int(os.environ.get("FACE_MAX_SIDE", "1920"))
# Chặn ảnh "bom giải nén" (kích thước khai báo rất lớn trong tệp nhỏ).
MAX_PIXELS = int(os.environ.get("FACE_MAX_PIXELS", "60000000"))


class InvalidImage(ValueError):
    """Dữ liệu không phải ảnh đọc được, hoặc ảnh quá lớn."""


def decode_image(data: bytes) -> tuple[np.ndarray, int, int]:
    """
    Đọc ảnh, xoay theo EXIF và thu nhỏ cạnh dài về MAX_SIDE.
    Trả về (ảnh BGR cho InsightFace, rộng, cao); rộng và cao là của ảnh đã xoay, trước khi thu nhỏ.
    """
    try:
        with Image.open(io.BytesIO(data)) as source:
            # Image.open chỉ đọc phần đầu tệp: kiểm tra kích thước trước khi giải mã cả ảnh.
            if source.width * source.height > MAX_PIXELS:
                raise InvalidImage("Ảnh quá lớn")
            oriented = ImageOps.exif_transpose(source)
            rgb = oriented.convert("RGB")
    except InvalidImage:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise InvalidImage("Không đọc được ảnh") from error
    width, height = rgb.size
    longest = max(width, height)
    if longest > MAX_SIDE:
        scale = MAX_SIDE / longest
        rgb = rgb.resize((max(1, round(width * scale)), max(1, round(height * scale))), Image.LANCZOS)
    array = np.asarray(rgb)
    return np.ascontiguousarray(array[:, :, ::-1]), width, height


def normalized_box(bbox: Any, width: int, height: int) -> dict[str, float]:
    """Khung (x1, y1, x2, y2) theo pixel thành {x, y, w, h} theo tỉ lệ 0..1 của ảnh, cắt trong khung ảnh."""
    x1, y1, x2, y2 = (float(v) for v in bbox[:4])
    x1 = min(max(x1, 0.0), width)
    x2 = min(max(x2, 0.0), width)
    y1 = min(max(y1, 0.0), height)
    y2 = min(max(y2, 0.0), height)
    return {
        "x": round(x1 / width, 6),
        "y": round(y1 / height, 6),
        "w": round((x2 - x1) / width, 6),
        "h": round((y2 - y1) / height, 6),
    }


def unit_vector(values: Any) -> np.ndarray:
    vector = np.asarray(values, dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(vector))
    return vector / norm if norm > 0 else vector


class Engine:
    """Giữ model trong bộ nhớ. Mỗi lần chỉ xử lý một ảnh để dùng CPU ổn định."""

    def __init__(self) -> None:
        self._app: Any = None
        self._lock = threading.Lock()

    @property
    def ready(self) -> bool:
        return self._app is not None

    def load(self) -> None:
        if self._app is not None:
            return
        from insightface.app import FaceAnalysis

        app = FaceAnalysis(
            name=MODEL_NAME,
            root=MODEL_ROOT,
            allowed_modules=["detection", "recognition"],
            providers=["CPUExecutionProvider"],
        )
        app.prepare(ctx_id=-1, det_size=(DET_SIZE, DET_SIZE))
        self._app = app

    def detect(self, data: bytes) -> dict[str, Any]:
        if self._app is None:
            raise RuntimeError("Model chưa được nạp")
        image, width, height = decode_image(data)
        scaled_height, scaled_width = image.shape[:2]
        with self._lock:
            faces = self._app.get(image)
        results = []
        for face in faces:
            raw = getattr(face, "normed_embedding", None)
            if raw is None:
                raw = getattr(face, "embedding", None)
            if raw is None:
                continue
            embedding = unit_vector(raw)
            if embedding.shape[0] != EMBEDDING_SIZE:
                raise RuntimeError(f"Embedding có {embedding.shape[0]} chiều, cần {EMBEDDING_SIZE}")
            results.append(
                {
                    "bbox": normalized_box(face.bbox, scaled_width, scaled_height),
                    "score": round(float(face.det_score), 4),
                    "embedding": [round(float(v), 6) for v in embedding],
                }
            )
        # Trái sang phải, rồi trên xuống dưới: thứ tự ổn định cho cùng một ảnh.
        results.sort(key=lambda item: (item["bbox"]["x"], item["bbox"]["y"]))
        return {"model": MODEL_NAME, "width": width, "height": height, "faces": results}
