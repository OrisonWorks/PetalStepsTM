"use client";

import { useEffect, useRef, useState } from "react";

type RecognitionResult = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onresult: ((event: RecognitionResult) => void) | null;
  start: () => void;
  stop: () => void;
};

type RecognitionConstructor = new () => Recognition;

type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

export function AdminAssistantVoiceControls({
  question,
  result,
  loading,
  onTranscript,
}: {
  question: string;
  result: string;
  loading: boolean;
  onTranscript: (text: string) => void;
}) {
  const recognition = useRef<Recognition | null>(null);
  const [supported, setSupported] = useState(false);
  const [recognitionSupported, setRecognitionSupported] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const browserWindow = window as SpeechWindow;
    const hasRecognition = Boolean(browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition);
    const hasSpeech = Boolean(window.speechSynthesis);
    setRecognitionSupported(hasRecognition);
    setSpeechSupported(hasSpeech);
    setSupported(hasRecognition || hasSpeech);
    return () => {
      recognition.current?.stop();
      window.speechSynthesis?.cancel();
    };
  }, []);

  const startListening = () => {
    const browserWindow = window as SpeechWindow;
    const Recognition = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setStatus("Voice input is not supported by this browser.");
      return;
    }
    const current = new Recognition();
    recognition.current = current;
    current.continuous = false;
    current.interimResults = false;
    current.lang = navigator.languages?.[0] || navigator.language || "en-US";
    current.onresult = (event) => {
      const transcript = Array.from({ length: event.results.length }, (_, index) => event.results[index][0]?.transcript || "").join(" ").trim();
      if (transcript) onTranscript(transcript);
    };
    current.onerror = () => {
      setListening(false);
      setStatus("Voice input could not be heard. Try again or type instead.");
    };
    current.onend = () => setListening(false);
    setStatus("Listening…");
    setListening(true);
    current.start();
  };

  const stopListening = () => {
    recognition.current?.stop();
    setListening(false);
    setStatus("");
  };

  const toggleSpeech = () => {
    if (!window.speechSynthesis || !result) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(result);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      setStatus("The answer could not be read aloud.");
    };
    setStatus("Reading the answer aloud…");
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  if (!supported) return null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {recognitionSupported && (
        <button
          type="button"
          onClick={listening ? stopListening : startListening}
          disabled={loading}
          className="rounded-lg border border-violet-200 px-3 py-1.5 text-xs font-semibold text-violet-700 disabled:opacity-50"
          aria-pressed={listening}
        >
          {listening ? "Stop listening" : "Ask by voice"}
        </button>
      )}
      {result && speechSupported && (
        <button
          type="button"
          onClick={toggleSpeech}
          className="rounded-lg border border-violet-200 px-3 py-1.5 text-xs font-semibold text-violet-700"
          aria-pressed={speaking}
        >
          {speaking ? "Stop speaking" : "Read answer aloud"}
        </button>
      )}
      {status && <span className="text-xs text-violet-600" aria-live="polite">{status}</span>}
      <span className="basis-full text-[10px] text-stone-400">Optional browser voice controls; no audio is stored by Petal Steps.</span>
      {question && listening && <span className="sr-only">Listening for your question</span>}
    </div>
  );
}
