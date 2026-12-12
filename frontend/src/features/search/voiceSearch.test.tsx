import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { voiceSearchTexts as t } from "../../shared/messages";
import { VoiceSearchButton, VoiceSearchError } from "./VoiceSearchButton";
import { voiceErrorText } from "./useVoiceSearch";
import {
  VOICE_ERROR_MS,
  VoiceController,
  speechRecognitionOf,
  transcriptOf,
  voiceErrorKind,
  voiceLang,
  type VoiceRecognition,
  type VoiceResultList,
  type VoiceSnapshot,
} from "./voiceRecognition";

/** A fake browser SpeechRecognition: the test says what it «hears». */
class FakeRecognition implements VoiceRecognition {
  static last: FakeRecognition | null = null;
  lang = "";
  interimResults = false;
  continuous = true;
  maxAlternatives = 0;
  onresult: VoiceRecognition["onresult"] = null;
  onerror: VoiceRecognition["onerror"] = null;
  onend: VoiceRecognition["onend"] = null;
  started = false;
  stopped = false;
  aborted = false;

  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  abort() {
    this.aborted = true;
  }
  /** Phrases heard so far: [text, isFinal]. */
  hear(...parts: [string, boolean][]) {
    const results = parts.map(([transcript, isFinal]) => ({
      isFinal,
      length: 1,
      0: { transcript },
    }));
    const list = Object.assign(results, { length: results.length });
    this.onresult?.({ results: list as unknown as VoiceResultList });
  }
  silence() {
    this.onend?.();
  }
  fail(error: string) {
    this.onerror?.({ error });
    this.onend?.();
  }
}

function setup() {
  const onText = vi.fn<(text: string) => void>();
  const onDone = vi.fn<(text: string) => void>();
  const states: VoiceSnapshot[] = [];
  const controller = new VoiceController(FakeRecognition, {
    onText,
    onDone,
    onChange: (s) => states.push(s),
  });
  return { controller, onText, onDone, states };
}

const rec = () => {
  if (FakeRecognition.last === null) throw new Error("not started");
  return FakeRecognition.last;
};

beforeEach(() => {
  FakeRecognition.last = null;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("🎤 only where the browser can recognise speech", () => {
  it("finds SpeechRecognition or webkitSpeechRecognition", () => {
    expect(speechRecognitionOf({ SpeechRecognition: FakeRecognition })).toBe(
      FakeRecognition,
    );
    expect(
      speechRecognitionOf({ webkitSpeechRecognition: FakeRecognition }),
    ).toBe(FakeRecognition);
    expect(speechRecognitionOf({})).toBeNull();
    expect(speechRecognitionOf(undefined)).toBeNull();
    // Node (the tests) has no speech recognition.
    expect(speechRecognitionOf()).toBeNull();
  });

  it("no button without support; a round «Пошук голосом» with it", () => {
    expect(
      renderToString(
        <VoiceSearchButton
          supported={false}
          listening={false}
          onToggle={() => {}}
        />,
      ),
    ).toBe("");
    const out = renderToString(
      <VoiceSearchButton supported listening={false} onToggle={() => {}} />,
    );
    expect(out).toContain('aria-label="Пошук голосом"');
    expect(out).toContain('aria-pressed="false"');
    expect(out).toContain("<svg");
  });

  it("while listening: pressed, olive (data-listening) and «Зупинити запис»", () => {
    const out = renderToString(
      <VoiceSearchButton supported listening onToggle={() => {}} />,
    );
    expect(out).toContain('data-listening="true"');
    expect(out).toContain('aria-pressed="true"');
    expect(out).toContain(`aria-label="${t.stop}"`);
    expect(t.listeningPlaceholder).toBe("Говоріть…");
  });
});

describe("listening", () => {
  it("uk-UA, or en-US in English; interim results on, one phrase", () => {
    expect(voiceLang("UA")).toBe("uk-UA");
    expect(voiceLang("EN")).toBe("en-US");
    const { controller, states } = setup();
    controller.start(voiceLang("EN"));
    expect(rec().lang).toBe("en-US");
    expect(rec().interimResults).toBe(true);
    expect(rec().continuous).toBe(false);
    expect(rec().started).toBe(true);
    expect(states.at(-1)).toEqual({ status: "listening", error: null });
  });

  it("the text appears while spoken, and stays when the buyer is silent", () => {
    const { controller, onText, onDone, states } = setup();
    controller.start("uk-UA");
    rec().hear(["чорна", false]);
    expect(onText).toHaveBeenLastCalledWith("чорна");
    rec().hear(["чорна ", true], ["сукня міді", false]);
    expect(onText).toHaveBeenLastCalledWith("чорна сукня міді");
    expect(onDone).not.toHaveBeenCalled();
    rec().silence();
    expect(onDone).toHaveBeenCalledWith("чорна сукня міді");
    expect(states.at(-1)).toEqual({ status: "idle", error: null });
  });

  it("🎤 again stops it, keeping the text", () => {
    const { controller, onDone } = setup();
    controller.toggle("uk-UA");
    rec().hear(["светр", false]);
    controller.toggle("uk-UA");
    expect(rec().stopped).toBe(true);
    expect(onDone).toHaveBeenCalledWith("светр");
    expect(controller.state.status).toBe("idle");
    // And starts a new one after that.
    controller.toggle("uk-UA");
    expect(controller.state.status).toBe("listening");
  });

  it("leaving the page turns the microphone off without callbacks", () => {
    const { controller, onDone } = setup();
    controller.start("uk-UA");
    const r = rec();
    controller.dispose();
    expect(r.aborted).toBe(true);
    r.hear(["пізно", true]);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("never searches by itself: it only fills the field", () => {
    // The field's state and the search («ЗНАЙТИ» / Enter) as the header uses them.
    let field = "";
    const search = vi.fn();
    const controller = new VoiceController(FakeRecognition, {
      onText: (text) => {
        field = text;
      },
      onDone: (text) => {
        field = text;
      },
      onChange: () => {},
    });
    controller.start("uk-UA");
    rec().hear(["лляна сорочка", true]);
    rec().silence();
    expect(field).toBe("лляна сорочка");
    expect(search).not.toHaveBeenCalled();
    expect(controller.state.status).toBe("idle");
  });

  it("joins the parts and trims the spaces", () => {
    const list = Object.assign(
      [
        { isFinal: true, length: 1, 0: { transcript: " біла  " } },
        { isFinal: false, length: 1, 0: { transcript: "футболка " } },
      ],
      { length: 2 },
    ) as unknown as VoiceResultList;
    expect(transcriptOf(list)).toBe("біла футболка");
  });
});

describe("errors under the field", () => {
  it("clear messages for each browser error", () => {
    expect(voiceErrorText(voiceErrorKind("not-allowed"))).toBe(
      "Дозволь доступ до мікрофона в браузері",
    );
    expect(voiceErrorText(voiceErrorKind("service-not-allowed"))).toBe(
      t.notAllowed,
    );
    expect(voiceErrorText(voiceErrorKind("no-speech"))).toBe(
      "Нічого не почули, спробуй ще раз",
    );
    expect(voiceErrorText(voiceErrorKind("network"))).toBe(
      "Не вдалося розпізнати голос",
    );
    expect(voiceErrorText(voiceErrorKind("audio-capture"))).toBe(t.failed);
    // A stop by the buyer is not an error.
    expect(voiceErrorKind("aborted")).toBeNull();
  });

  it("shows the error and hides it after 4 s; no «done» after an error", () => {
    vi.useFakeTimers();
    const { controller, onDone } = setup();
    controller.start("uk-UA");
    rec().fail("no-speech");
    expect(controller.state).toEqual({ status: "error", error: "no-speech" });
    expect(onDone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(VOICE_ERROR_MS - 1);
    expect(controller.state.status).toBe("error");
    vi.advanceTimersByTime(1);
    expect(controller.state).toEqual({ status: "idle", error: null });
  });

  it("a new start clears the old error", () => {
    vi.useFakeTimers();
    const { controller } = setup();
    controller.start("uk-UA");
    rec().fail("not-allowed");
    controller.start("uk-UA");
    expect(controller.state).toEqual({ status: "listening", error: null });
    vi.advanceTimersByTime(VOICE_ERROR_MS);
    expect(controller.state.status).toBe("listening");
  });

  it("the message is an alert under the field", () => {
    expect(renderToString(<VoiceSearchError text={null} />)).toBe("");
    expect(renderToString(<VoiceSearchError text={t.noSpeech} />)).toContain(
      `role="alert">${t.noSpeech}`,
    );
  });
});
