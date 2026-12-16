export const VOICE_LANG = "vi-VN";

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

export function recognitionCtor(scope: unknown = typeof window === "undefined" ? undefined : window) {
  const w = scope as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor } | undefined;
  return w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null;
}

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

export function appendSpoken(base: string, spoken: string, maxLength: number) {
  const text = spoken.replace(/\s+/g, " ").trim();
  if (!text) return base.slice(0, maxLength);
  const head = base.replace(/\s+$/, "");
  return (head ? `${head} ${text}` : text).slice(0, maxLength);
}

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
