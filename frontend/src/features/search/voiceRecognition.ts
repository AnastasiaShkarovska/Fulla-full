/**
 * Voice input of the header search, without React: the browser's own speech recognition
 * (Web Speech API: Chrome, Edge, Safari) turned into «listening / the text so far / done /
 * an error». FULLA sends no audio anywhere itself: the browser recognises the speech.
 */

/** The parts of a SpeechRecognition result list the search reads. */
export interface VoiceResultList {
  readonly length: number;
  readonly [index: number]: {
    readonly isFinal: boolean;
    readonly length: number;
    readonly [index: number]: { readonly transcript: string };
  };
}

/** The parts of the browser's SpeechRecognition the search uses (a fake one in the tests). */
export interface VoiceRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: VoiceResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type VoiceRecognitionConstructor = new () => VoiceRecognition;

/** The browser's SpeechRecognition (webkit-prefixed in Chrome and Safari), or null. */
export function speechRecognitionOf(
  scope: unknown = typeof window === "undefined" ? undefined : window,
): VoiceRecognitionConstructor | null {
  if (typeof scope !== "object" || scope === null) return null;
  const found =
    (scope as { SpeechRecognition?: unknown }).SpeechRecognition ??
    (scope as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  return typeof found === "function"
    ? (found as VoiceRecognitionConstructor)
    : null;
}

/** «uk-UA», or «en-US» while the site is in English. */
export function voiceLang(language: "UA" | "EN"): string {
  return language === "EN" ? "en-US" : "uk-UA";
}

/** Everything heard so far, final and interim parts together. */
export function transcriptOf(results: VoiceResultList): string {
  let text = "";
  for (let i = 0; i < results.length; i += 1) {
    text += results[i]?.[0]?.transcript ?? "";
  }
  return text.replace(/\s+/g, " ").trim();
}

export type VoiceErrorKind = "not-allowed" | "no-speech" | "other";

/** The browser's error names, as the three messages under the field. */
export function voiceErrorKind(error: string): VoiceErrorKind | null {
  switch (error) {
    // A stop by the buyer (🎤 again, Esc, leaving the page): no message.
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "not-allowed";
    case "no-speech":
      return "no-speech";
    default:
      return "other";
  }
}

export type VoiceStatus = "idle" | "listening" | "error";

export interface VoiceSnapshot {
  status: VoiceStatus;
  error: VoiceErrorKind | null;
}

export interface VoiceCallbacks {
  /** The text so far, while the buyer speaks (interim results). */
  onText: (text: string) => void;
  /** The buyer stopped speaking: the recognised text (may be ""). Nothing is searched. */
  onDone: (text: string) => void;
  onChange: (snapshot: VoiceSnapshot) => void;
}

/** How long an error stays under the field. */
export const VOICE_ERROR_MS = 4000;

/**
 * One voice input at a time: start() listens once (continuous = false, interim results on),
 * stop() ends it. The text goes to onText while it is spoken and to onDone at the end; an error
 * is shown for VOICE_ERROR_MS, then the state is idle again.
 */
export class VoiceController {
  private recognition: VoiceRecognition | null = null;
  private heard = "";
  private failed = false;
  private errorTimer: ReturnType<typeof setTimeout> | null = null;
  private snapshot: VoiceSnapshot = { status: "idle", error: null };

  constructor(
    private readonly Recognition: VoiceRecognitionConstructor,
    private readonly callbacks: VoiceCallbacks,
  ) {}

  get state(): VoiceSnapshot {
    return this.snapshot;
  }

  start(lang: string): void {
    if (this.recognition !== null) return;
    this.clearError();
    const recognition = new this.Recognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    this.heard = "";
    this.failed = false;
    recognition.onresult = (event) => {
      if (this.recognition !== recognition) return;
      this.heard = transcriptOf(event.results);
      this.callbacks.onText(this.heard);
    };
    recognition.onerror = (event) => {
      if (this.recognition !== recognition) return;
      const kind = voiceErrorKind(event.error);
      if (kind === null) return;
      this.failed = true;
      this.showError(kind);
    };
    recognition.onend = () => {
      if (this.recognition !== recognition) return;
      this.recognition = null;
      if (!this.failed) {
        this.set({ status: "idle", error: null });
        this.callbacks.onDone(this.heard);
      }
    };
    this.recognition = recognition;
    this.set({ status: "listening", error: null });
    try {
      recognition.start();
    } catch {
      // start() throws when the browser can't listen now (another recognition is running).
      this.recognition = null;
      this.showError("other");
    }
  }

  /** Ends listening; the text heard so far stays (onDone). */
  stop(): void {
    const recognition = this.recognition;
    if (recognition === null) return;
    recognition.stop();
  }

  toggle(lang: string): void {
    if (this.recognition !== null) this.stop();
    else this.start(lang);
  }

  /** Leaving the page: stop without a message and without callbacks. */
  dispose(): void {
    const recognition = this.recognition;
    this.recognition = null;
    this.clearError();
    if (recognition !== null) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
    }
  }

  private showError(kind: VoiceErrorKind): void {
    this.clearError();
    this.set({ status: "error", error: kind });
    this.errorTimer = setTimeout(() => {
      this.errorTimer = null;
      if (this.recognition === null) this.set({ status: "idle", error: null });
    }, VOICE_ERROR_MS);
  }

  private clearError(): void {
    if (this.errorTimer !== null) clearTimeout(this.errorTimer);
    this.errorTimer = null;
  }

  private set(snapshot: VoiceSnapshot): void {
    this.snapshot = snapshot;
    this.callbacks.onChange(snapshot);
  }
}
