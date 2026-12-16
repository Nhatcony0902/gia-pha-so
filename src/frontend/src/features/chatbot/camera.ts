export type CameraFacing = "environment" | "user";

type MediaNavigator = {
  mediaDevices?: { getUserMedia?: unknown };
};

export function cameraSupported(
  nav: MediaNavigator | undefined = globalThis.navigator,
): boolean {
  return typeof nav?.mediaDevices?.getUserMedia === "function";
}

export function prefersNativeCamera(
  win: Pick<Window, "matchMedia"> | undefined = globalThis.window,
): boolean {
  return (
    win?.matchMedia?.("(hover: none) and (pointer: coarse)").matches === true
  );
}

export function cameraConstraints(
  facing: CameraFacing,
): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  };
}

function errorName(error: unknown): string {
  return typeof error === "object" && error !== null && "name" in error
    ? String((error as { name: unknown }).name)
    : "";
}

export const CAMERA_LOST_MESSAGE =
  "Camera vừa bị ngắt. Bạn kiểm tra lại camera rồi bấm Thử lại.";

export const CAMERA_RETRY_MS = 500;

export function isTransientCameraError(error: unknown): boolean {
  return ["NotReadableError", "AbortError"].includes(errorName(error));
}

export function cameraErrorMessage(error: unknown): string {
  switch (errorName(error)) {
    case "NotAllowedError":
    case "SecurityError":
      return "Trang chưa được phép dùng camera. Bạn bấm vào biểu tượng ổ khóa cạnh địa chỉ trang, cho phép Camera rồi thử lại.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "Không tìm thấy camera trên máy này.";
    case "NotReadableError":
    case "AbortError":
      return "Camera đang được ứng dụng khác dùng. Bạn đóng ứng dụng đó rồi thử lại.";
    default:
      return "Không mở được camera.";
  }
}

export async function captureFrame(video: HTMLVideoElement): Promise<Blob> {
  const { videoWidth: width, videoHeight: height } = video;
  if (!width || !height) throw new Error("Camera chưa sẵn sàng");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Không tạo được canvas");
  context.drawImage(video, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) throw new Error("Không chụp được khung hình");
  return blob;
}
