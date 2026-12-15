"""Chạy trong container: docker compose run --rm face-service python -m pytest -q"""

from __future__ import annotations

import io

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from insightface.data import get_image
from PIL import Image

from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def jpeg(image_bgr: np.ndarray) -> bytes:
    ok, encoded = cv2.imencode(".jpg", image_bgr, [cv2.IMWRITE_JPEG_QUALITY, 92])
    assert ok
    return encoded.tobytes()


def detect(client: TestClient, data: bytes) -> dict:
    response = client.post("/detect", content=data, headers={"content-type": "application/octet-stream"})
    assert response.status_code == 200, response.text
    return response.json()


def vector(face: dict) -> np.ndarray:
    return np.asarray(face["embedding"], dtype=np.float32)


@pytest.fixture(scope="module")
def group_photo():
    """Ảnh nhóm mẫu đi kèm thư viện InsightFace (nhiều người)."""
    return get_image("t1")


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "model": "buffalo_l", "embeddingSize": 512}


def test_group_photo_has_many_faces(client, group_photo):
    result = detect(client, jpeg(group_photo))
    height, width = group_photo.shape[:2]
    assert result["width"] == width and result["height"] == height
    faces = result["faces"]
    assert len(faces) >= 3
    xs = [face["bbox"]["x"] for face in faces]
    assert xs == sorted(xs), "các mặt phải xếp từ trái sang phải"
    for face in faces:
        box = face["bbox"]
        assert 0 <= box["x"] <= 1 and 0 <= box["y"] <= 1
        assert 0 < box["w"] <= 1 and 0 < box["h"] <= 1
        assert 0 < face["score"] <= 1
        assert len(face["embedding"]) == 512
        assert abs(float(np.linalg.norm(vector(face))) - 1) < 1e-3


def test_same_person_is_closer_than_other_people(client, group_photo):
    faces = detect(client, jpeg(group_photo))["faces"]
    target, others = faces[0], faces[1:]
    height, width = group_photo.shape[:2]
    box = target["bbox"]
    # Cắt quanh mặt đầu tiên (thêm lề), lật ngang và phóng to: cùng người nhưng ảnh khác.
    margin_x, margin_y = box["w"] * 0.6, box["h"] * 0.6
    x1 = max(0, int((box["x"] - margin_x) * width))
    y1 = max(0, int((box["y"] - margin_y) * height))
    x2 = min(width, int((box["x"] + box["w"] + margin_x) * width))
    y2 = min(height, int((box["y"] + box["h"] + margin_y) * height))
    crop = cv2.flip(group_photo[y1:y2, x1:x2], 1)
    crop = cv2.resize(crop, None, fx=1.5, fy=1.5, interpolation=cv2.INTER_CUBIC)
    crop_faces = detect(client, jpeg(crop))["faces"]
    assert crop_faces, "phải tìm thấy mặt trong ảnh cắt"
    biggest = max(crop_faces, key=lambda face: face["bbox"]["w"] * face["bbox"]["h"])
    same = float(vector(target) @ vector(biggest))
    other = max(float(vector(face) @ vector(biggest)) for face in others)
    assert same > 0.5
    assert same > other + 0.2


def test_image_without_faces(client):
    gradient = np.tile(np.linspace(0, 255, 640, dtype=np.uint8), (480, 1))
    image = cv2.merge([gradient, np.flipud(gradient), np.full_like(gradient, 128)])
    assert detect(client, jpeg(image))["faces"] == []


def test_png_with_exif_rotation_reports_oriented_size(client):
    buffer = io.BytesIO()
    image = Image.new("RGB", (300, 200), (200, 180, 160))
    exif = Image.Exif()
    exif[0x0112] = 6  # xoay 90 độ
    image.save(buffer, format="JPEG", exif=exif)
    result = detect(client, buffer.getvalue())
    assert (result["width"], result["height"]) == (200, 300)


def test_rejects_non_image(client):
    response = client.post("/detect", content=b"not an image at all")
    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_IMAGE"


def test_rejects_empty_body(client):
    response = client.post("/detect", content=b"")
    assert response.status_code == 400
    assert response.json()["code"] == "IMAGE_REQUIRED"
