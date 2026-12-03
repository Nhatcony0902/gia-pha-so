/**
 * Nói thay vì gõ (Task 19), bằng nhận dạng giọng nói có sẵn của trình duyệt (Web Speech API,
 * tiếng Việt). Âm thanh do trình duyệt gửi tới dịch vụ nhận dạng của nó (Chrome: Google, Edge:
 * Microsoft), không qua máy chủ của ứng dụng, không tốn lượt Gemini. Phần thuần ở đây để test được.
 */

export const VOICE_LANG = "vi-VN";

/** Phần của SpeechRecognition mà ứng dụng dùng (kiểu DOM chưa có trong lib.dom của TypeScript). */
export type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export type RecognitionResultEvent = {
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type RecognitionCtor = new () => RecognitionLike;

/** Trình duyệt có nhận dạng giọng nói không (Chrome, Edge, Safari: có; Firefox: không). */
export function recognitionCtor(scope: unknown = typeof window === "undefined" ? undefined : window) {
  const w = scope as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor } | undefined;
  return w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null;
}

/** Chữ đã nhận dạng tới giờ: phần chắc chắn và phần đang nghe (còn đổi). */
export function transcriptOf(event: RecognitionResultEvent) {
  let final = "";
  let interim = "";
  for (let i = 0; i < event.results.length; i++) {
    const result = event.results[i]!;
    if (result.isFinal) final += result[0].transcript;
    else interim += result[0].transcript;
  }
  return { final: final.trim(), interim: interim.trim() };
}

/**
 * Ghép chữ nói vào chữ đã có trong ô (nói tiếp sau chữ đang gõ), cách nhau một khoảng trắng,
 * không quá `maxLength` ký tự.
 */
export function appendSpoken(base: string, spoken: string, maxLength: number) {
  const text = spoken.replace(/\s+/g, " ").trim();
  if (!text) return base.slice(0, maxLength);
  const head = base.replace(/\s+$/, "");
  return (head ? `${head} ${text}` : text).slice(0, maxLength);
}

/** Câu báo lỗi cho người dùng theo mã lỗi của Web Speech API. null: không cần báo (người dùng tự dừng). */
export function voiceErrorMessage(code: string): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "no-speech":
      return "Không nghe thấy gì. Bạn bấm micro rồi nói lại nhé.";
    case "audio-capture":
      return "Không tìm thấy micro. Hãy cắm micro hoặc kiểm tra cài đặt âm thanh của máy.";
    case "not-allowed":
    case "service-not-allowed":
      return "Trình duyệt đang chặn micro. Bấm biểu tượng ổ khóa cạnh địa chỉ trang, cho phép Micro rồi thử lại.";
    case "network":
      return "Không kết nối được dịch vụ nhận dạng giọng nói của trình duyệt. Kiểm tra mạng rồi thử lại.";
    case "language-not-supported":
      return "Trình duyệt này chưa nhận dạng được tiếng Việt. Hãy thử Chrome hoặc Edge.";
    default:
      return "Không nhận dạng được giọng nói. Bạn thử lại hoặc gõ câu hỏi nhé.";
  }
}
