import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Speaker,
  pickVietnameseVoice,
  type SynthLike,
  type UtteranceLike,
} from "./speech";

export type SpeechStatus = "unsupported" | "no-voice" | "ready";

export function useSpeech() {
  const synth =
    typeof window !== "undefined" && "speechSynthesis" in window
      ? window.speechSynthesis
      : null;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(
    () => synth?.getVoices() ?? [],
  );
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const speakerRef = useRef<Speaker | null>(null);

  useEffect(() => {
    if (!synth) return;
    const update = () => setVoices(synth.getVoices());
    update();
    synth.addEventListener?.("voiceschanged", update);
    return () => synth.removeEventListener?.("voiceschanged", update);
  }, [synth]);

  useEffect(() => () => speakerRef.current?.stop(), []);

  const voice = useMemo(() => pickVietnameseVoice(voices), [voices]);
  const status: SpeechStatus = !synth
    ? "unsupported"
    : voices.length > 0 && !voice
      ? "no-voice"
      : "ready";

  const speaker = useCallback(() => {
    if (!synth) return null;
    speakerRef.current ??= new Speaker(
      synth as unknown as SynthLike,
      (text) => new SpeechSynthesisUtterance(text) as unknown as UtteranceLike,
    );
    return speakerRef.current;
  }, [synth]);

  const stop = useCallback(() => {
    speakerRef.current?.stop();
    setSpeakingId(null);
  }, []);

  const speak = useCallback(
    (id: string, text: string) => {
      if (status !== "ready") return;
      const started = speaker()?.speak(text, {
        voice,
        onEnd: () =>
          setSpeakingId((current) => (current === id ? null : current)),
      });
      setSpeakingId(started ? id : null);
    },
    [speaker, status, voice],
  );

  const toggle = useCallback(
    (id: string, text: string) => {
      if (speakingId === id) stop();
      else speak(id, text);
    },
    [speak, speakingId, stop],
  );

  return {
    status,
    voiceName: voice?.name,
    speakingId,
    speak,
    stop,
    toggle,
  };
}
