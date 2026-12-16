export const MAX_UTTERANCE_LENGTH = 180;

const TERMINAL = /[.!?…:;]$/;

export function speechText(markdown: string): string {
  const lines = markdown
    .split(/\r?\n/)
    .map((raw) =>
      raw
        .replace(/^\s*#{1,6}\s+/, "")
        .replace(/^\s*>\s?/, "")
        .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
        .trim(),
    )
    .filter(Boolean)
    .map((line) => readInline(line))
    .filter(Boolean)
    .map((line) => (TERMINAL.test(line) ? line : `${line}.`));
  return lines.join(" ").replace(/\s+/g, " ").trim();
}

function readInline(line: string): string {
  return (
    line
      .replace(/\[([^\]\n]+)\]\([^)\s]*\)/g, "$1")
      .replace(/\*\*([^*\n]+)\*\*/g, "$1")
      .replace(/__([^_\n]+)__/g, "$1")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(
        /(?:ngày\s+)?\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/gi,
        (_, d: string, m: string, y: string) =>
          `ngày ${Number(d)} tháng ${Number(m)} năm ${y}`,
      )
      .replace(/\b(\d{3,4})\s*[–—-]\s*(\d{3,4}|nay)\b/g, "$1 đến $2")
      .replace(/\s+[–—-]\s+/g, ", ")
      .replace(/[*_#|`~]/g, "")
      .replace(/\(\s*\)/g, "")
      .replace(/\s+([,.!?;:])/g, "$1")
      .trim()
  );
}

export function splitSentences(
  text: string,
  maxLength = MAX_UTTERANCE_LENGTH,
): string[] {
  const sentences = text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return sentences.flatMap((sentence) =>
    sentence.length <= maxLength
      ? [sentence]
      : packPieces(sentence.split(/(?<=[,;:])\s+/), maxLength),
  );
}

function packPieces(pieces: string[], maxLength: number): string[] {
  const chunks: string[] = [];
  let current = "";
  const push = (piece: string) => {
    const next = current ? `${current} ${piece}` : piece;
    if (next.length <= maxLength) current = next;
    else {
      if (current) chunks.push(current);
      current = piece;
    }
  };
  for (const piece of pieces) {
    if (piece.length <= maxLength) push(piece);
    else piece.split(/\s+/).forEach(push);
  }
  if (current) chunks.push(current);
  return chunks;
}

export type VoiceLike = {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
};

export function pickVietnameseVoice<V extends VoiceLike>(
  voices: readonly V[],
): V | undefined {
  const score = (voice: V) =>
    (/natural/i.test(voice.name) ? 4 : 0) +
    (/online/i.test(voice.name) ? 2 : 0) +
    (/google/i.test(voice.name) ? 1 : 0) +
    (voice.lang.toLowerCase().replace("_", "-") === "vi-vn" ? 1 : 0);
  return voices
    .filter((voice) => /^vi\b/i.test(voice.lang.replace("_", "-")))
    .sort((a, b) => score(b) - score(a))[0];
}

export type UtteranceLike = {
  text: string;
  lang: string;
  voice: VoiceLike | null;
  rate: number;
  volume: number;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

export type SynthLike = {
  speak(utterance: UtteranceLike): void;
  cancel(): void;
};

export class Speaker {
  private session = 0;
  private current: UtteranceLike | null = null;

  constructor(
    private readonly synth: SynthLike,
    private readonly createUtterance: (text: string) => UtteranceLike,
  ) {}

  speak(
    markdown: string,
    options: { voice?: VoiceLike; rate?: number; onEnd?: () => void } = {},
  ): boolean {
    this.stop();
    const chunks = splitSentences(speechText(markdown));
    if (!chunks.length) return false;
    const session = ++this.session;
    const finish = () => {
      if (session !== this.session) return;
      this.session++;
      this.current = null;
      options.onEnd?.();
    };
    const next = (index: number) => {
      if (session !== this.session) return;
      if (index >= chunks.length) return finish();
      const utterance = this.createUtterance(chunks[index]!);
      utterance.lang = options.voice?.lang ?? "vi-VN";
      if (options.voice) utterance.voice = options.voice;
      utterance.rate = options.rate ?? 1;
      utterance.onend = () => next(index + 1);
      utterance.onerror = () => {
        if (session !== this.session) return;
        this.synth.cancel();
        finish();
      };
      this.current = utterance;
      this.synth.speak(utterance);
    };
    next(0);
    return true;
  }

  stop() {
    this.session++;
    this.current = null;
    this.synth.cancel();
  }
}
