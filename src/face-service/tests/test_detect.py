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


def test_jpeg_with_exif_rotation_reports_oriented_size(client):
    buffer = io.BytesIO()
    image = Image.new("RGB", (300, 200), (200, 180, 160))
    exif = Image.Exif()
    exif[0x0112] = 6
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


@pytest.fixture
def bare_client():
    yield TestClient(app, raise_server_exceptions=False)


def test_rejects_declared_content_length_over_max_bytes(bare_client, monkeypatch):
    import app.main as main

    monkeypatch.setattr(main, "MAX_BYTES", 10)
    response = bare_client.post("/detect", content=b"x" * 11, headers={"content-type": "application/octet-stream"})
    assert response.status_code == 413
    assert response.json() == {"code": "IMAGE_TOO_LARGE", "message": "Ảnh quá lớn"}


def test_rejects_streamed_body_over_max_bytes(bare_client, monkeypatch):
    import app.main as main

    monkeypatch.setattr(main, "MAX_BYTES", 10)

    def chunks():
        yield b"12345"
        yield b"67890"
        yield b"X"

    response = bare_client.post("/detect", content=chunks(), headers={"content-type": "application/octet-stream"})
    assert "content-length" not in {key.lower() for key in response.request.headers}
    assert response.status_code == 413
    assert response.json()["code"] == "IMAGE_TOO_LARGE"


def test_body_at_max_bytes_is_not_too_large(bare_client, monkeypatch):
    import app.main as main

    monkeypatch.setattr(main, "MAX_BYTES", 19)
    response = bare_client.post("/detect", content=b"not an image at all")
    assert response.status_code != 413


def png(width: int, height: int) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), (120, 130, 140)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_decode_image_rejects_too_many_pixels(monkeypatch):
    import app.engine as engine

    monkeypatch.setattr(engine, "MAX_PIXELS", 100)
    with pytest.raises(engine.InvalidImage, match="Ảnh quá lớn"):
        engine.decode_image(png(11, 10))
    _, width, height = engine.decode_image(png(10, 10))
    assert (width, height) == (10, 10)


def test_decode_image_scales_down_to_max_side(monkeypatch):
    import app.engine as engine

    monkeypatch.setattr(engine, "MAX_SIDE", 50)
    array, width, height = engine.decode_image(png(200, 100))
    assert (width, height) == (200, 100)
    assert array.shape == (25, 50, 3)


def test_too_many_pixels_returns_invalid_image(client, monkeypatch):
    import app.engine as engine

    monkeypatch.setattr(engine, "MAX_PIXELS", 100)
    response = client.post("/detect", content=png(20, 20))
    assert response.status_code == 400
    assert response.json() == {"code": "INVALID_IMAGE", "message": "Ảnh quá lớn"}


def test_normalized_box_clamps_to_image():
    from app.engine import normalized_box

    assert normalized_box([-10, -20, 110, 220, 0.9], 100, 200) == {"x": 0.0, "y": 0.0, "w": 1.0, "h": 1.0}
    assert normalized_box(np.array([25.0, 50.0, 75.0, 150.0]), 100, 200) == {
        "x": 0.25,
        "y": 0.25,
        "w": 0.5,
        "h": 0.5,
    }
    assert normalized_box([150, 300, 200, 400], 100, 200) == {"x": 1.0, "y": 1.0, "w": 0.0, "h": 0.0}
    assert normalized_box([1, 1, 2, 2], 3, 3) == {"x": 0.333333, "y": 0.333333, "w": 0.333333, "h": 0.333333}


def test_unit_vector_normalizes_and_keeps_zero_vector():
    from app.engine import unit_vector

    result = unit_vector([[3.0, 4.0]])
    assert result.dtype == np.float32
    assert result.shape == (2,)
    assert np.allclose(result, [0.6, 0.8])
    zero = unit_vector(np.zeros(512))
    assert zero.shape == (512,)
    assert not np.isnan(zero).any()
    assert np.all(zero == 0)
