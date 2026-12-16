import { useCallback, useEffect, useRef, useState } from "react";
import {
  VOICE_LANG,
  appendSpoken,
  recognitionCtor,
  transcriptOf,
  voiceErrorMessage,
  type RecognitionLike,
} from "./voice";

export function useVoiceInput({
  value,
  onChange,
  maxLength,
}: {
  value: string;
  onChange: (text: string) => void;
  maxLength: number;
}) {
  const Ctor = recognitionCtor();
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (!Ctor || recognitionRef.current) return;
    setError(null);
    const recognition = new Ctor();
    recognition.lang = VOICE_LANG;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    const base = valueRef.current;
    recognition.onresult = (event) => {
      const { final, interim } = transcriptOf(event);
      onChangeRef.current(appendSpoken(base, `${final} ${interim}`, maxLength));
    };
    recognition.onerror = (event) => setError(voiceErrorMessage(event.error));
    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setError(voiceErrorMessage("unknown"));
    }
  }, [Ctor, maxLength]);

  const toggle = useCallback(() => {
    if (recognitionRef.current) stop();
    else start();
  }, [start, stop]);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  return {
    supported: Boolean(Ctor),
    listening,
    error,
    clearError: () => setError(null),
    start,
    stop,
    toggle,
  };
}
