from .engine import MODEL_NAME, MODEL_ROOT, Engine

if __name__ == "__main__":
    Engine().load()
    print(f"Đã nạp model {MODEL_NAME} tại {MODEL_ROOT}")
