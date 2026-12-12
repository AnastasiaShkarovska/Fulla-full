import { useEffect, useRef, useState } from "react";
import { APP_LANGUAGE } from "../../shared/locale";
import { voiceSearchTexts as t } from "../../shared/messages";
import {
  VoiceController,
  speechRecognitionOf,
  voiceLang,
  type VoiceErrorKind,
  type VoiceRecognitionConstructor,
  type VoiceSnapshot,
  type VoiceStatus,
} from "./voiceRecognition";

/** How long the field may stay without the focus before the microphone turns off. */
export const VOICE_BLUR_STOP_MS = 3000;

export interface UseVoiceSearchOptions {
  /** The text so far, while the buyer speaks: put it in the field. */
  onText: (text: string) => void;
  /**
   * The buyer stopped speaking: the recognised text stays in the field, the cursor at its end,
   * the suggestions open. NEVER search here: only «ЗНАЙТИ» or Enter search.
   */
  onDone: (text: string) => void;
  /** A change (the page's path) stops listening: leaving the page turns the microphone off. */
  resetKey?: string;
  /** Tests: a fake SpeechRecognition instead of the browser's (null = not supported). */
  recognition?: VoiceRecognitionConstructor | null;
  /** Tests: the site's language (UA → uk-UA, EN → en-US). */
  language?: "UA" | "EN";
}

export interface VoiceSearch {
  /** The browser can recognise speech; without it there is no 🎤 at all. */
  supported: boolean;
  status: VoiceStatus;
  listening: boolean;
  /** The message under the field (gone after 4 s), or null. */
  errorText: string | null;
  start: () => void;
  stop: () => void;
  /** 🎤: starts, or stops while listening. */
  toggle: () => void;
  /** The field lost the focus: the microphone turns off unless it comes back soon. */
  onFieldBlur: () => void;
  /** The field has the focus again. */
  onFieldFocus: () => void;
}

/** The message of an error kind. */
export function voiceErrorText(kind: VoiceErrorKind | null): string | null {
  switch (kind) {
    case "not-allowed":
      return t.notAllowed;
    case "no-speech":
      return t.noSpeech;
    case "other":
      return t.failed;
    case null:
      return null;
  }
}

/**
 * Voice input of the header search (🎤). The browser's SpeechRecognition hears one phrase in
 * the site's language and gives its text as it is spoken; the search itself waits for
 * «ЗНАЙТИ» or Enter.
 */
export function useVoiceSearch({
  onText,
  onDone,
  resetKey,
  recognition,
  language = APP_LANGUAGE,
}: UseVoiceSearchOptions): VoiceSearch {
  const [Recognition] = useState(() =>
    recognition !== undefined ? recognition : speechRecognitionOf(),
  );
  const [snapshot, setSnapshot] = useState<VoiceSnapshot>({
    status: "idle",
    error: null,
  });
  // The latest callbacks, so the controller (made once) always calls the current ones.
  const callbacks = useRef({ onText, onDone });
  useEffect(() => {
    callbacks.current = { onText, onDone };
  });
  const controller = useRef<VoiceController | null>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const get = (): VoiceController | null => {
    if (Recognition === null) return null;
    controller.current ??= new VoiceController(Recognition, {
      onText: (text) => callbacks.current.onText(text),
      onDone: (text) => callbacks.current.onDone(text),
      onChange: setSnapshot,
    });
    return controller.current;
  };
  const cancelBlur = () => {
    if (blurTimer.current !== null) clearTimeout(blurTimer.current);
    blurTimer.current = null;
  };

  // Another page, or the search gone: the microphone turns off.
  useEffect(
    () => () => {
      cancelBlur();
      controller.current?.dispose();
      controller.current = null;
      setSnapshot({ status: "idle", error: null });
    },
    [resetKey],
  );

  const lang = voiceLang(language);
  return {
    supported: Recognition !== null,
    status: snapshot.status,
    listening: snapshot.status === "listening",
    errorText: voiceErrorText(snapshot.error),
    start: () => get()?.start(lang),
    stop: () => controller.current?.stop(),
    toggle: () => get()?.toggle(lang),
    onFieldBlur: () => {
      cancelBlur();
      blurTimer.current = setTimeout(() => {
        blurTimer.current = null;
        controller.current?.stop();
      }, VOICE_BLUR_STOP_MS);
    },
    onFieldFocus: cancelBlur,
  };
}
