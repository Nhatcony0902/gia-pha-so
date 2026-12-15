FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    FACE_MODEL=buffalo_l \
    FACE_MODEL_ROOT=/opt/insightface

WORKDIR /app

# Thư viện hệ thống mà OpenCV (cài kèm InsightFace) cần khi import.
RUN apt-get update \
  && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libxcb1 \
  && rm -rf /var/lib/apt/lists/*

COPY requirements.txt requirements-dev.txt ./
RUN pip install -r requirements.txt -r requirements-dev.txt

# Tải model lúc build (khoảng vài trăm MB) để container chạy không cần mạng.
COPY app ./app
RUN python -m app.download_model && chmod -R a+rX "$FACE_MODEL_ROOT"

COPY pytest.ini ./
COPY tests ./tests

RUN useradd --create-home --uid 10001 app
USER app

EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
