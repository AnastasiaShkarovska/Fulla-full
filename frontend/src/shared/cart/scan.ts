/**
 * «Сканувати» of «Промокод» at checkout: what a scanned QR code means and why the camera may not
 * start. Pure rules, the tests call them; the camera itself is in ScanDialog.tsx.
 */

/** The same form as the server's promo codes (promo_codes.code: ^[A-Z0-9_-]{2,32}$). */
const CODE = /^[A-Za-z0-9_-]{2,32}$/;

export type Scanned =
  | { kind: "code"; code: string }
  /** A «Сертифікат FULLA»: a demo for now, nothing to apply. */
  | { kind: "certificate" }
  /** Not a code: an unrelated QR (a site, a contact card…). */
  | { kind: "other" };

/**
 * A scanned text → a code: the code itself («FULLA10»), or a link with ?code= (or ?promo=);
 * a link to «Сертифікат FULLA» (or a «CERT…» code with ?certificate=) is a certificate.
 */
export function parseScanned(text: string): Scanned {
  const value = text.trim();
  if (CODE.test(value)) return { kind: "code", code: value.toUpperCase() };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: "other" };
  }
  if (
    url.pathname.replace(/\/+$/, "").endsWith("/certificate") ||
    url.searchParams.has("certificate")
  ) {
    return { kind: "certificate" };
  }
  const code = url.searchParams.get("code") ?? url.searchParams.get("promo");
  if (code !== null && CODE.test(code.trim())) {
    return { kind: "code", code: code.trim().toUpperCase() };
  }
  return { kind: "other" };
}

export type CameraProblem =
  /** Not https (or localhost): browsers give no camera there. */
  | "insecure"
  /** The browser has no camera API, or the device no camera. */
  | "noCamera"
  /** The buyer (or the browser's settings) said no. */
  | "denied"
  /** Anything else (the camera is busy, …). */
  | "failed";

/** Can the camera be asked for at all on this page? null = yes. */
export function cameraProblemBeforeStart(env: {
  isSecureContext: boolean;
  hasMediaDevices: boolean;
}): CameraProblem | null {
  if (!env.isSecureContext) return "insecure";
  if (!env.hasMediaDevices) return "noCamera";
  return null;
}

/** getUserMedia's error → what to tell the buyer. */
export function cameraProblemOf(error: unknown): CameraProblem {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "noCamera";
  }
  return "failed";
}

/** The back camera on a phone; any camera elsewhere. */
export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: { facingMode: { ideal: "environment" } },
  audio: false,
};

/** Every track of the stream off: the camera's light goes out. */
export function stopStream(stream: StreamLike | null): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

/** The part of a MediaStream the scanner uses. */
export interface StreamLike {
  getTracks: () => { stop: () => void }[];
}

/** The part of the browser's BarcodeDetector the scanner uses. */
export interface DetectorLike {
  detect: (source: unknown) => Promise<{ rawValue: string }[]>;
}

/** One frame → the first QR code's text, by the browser's BarcodeDetector. */
export function detectorReader(
  detector: DetectorLike,
  source: unknown,
): () => Promise<string | null> {
  return async () => {
    const found = await detector.detect(source);
    return found[0]?.rawValue ?? null;
  };
}

/** How often a frame is read (≈ 4 a second: quick enough, light on a phone). */
export const SCAN_INTERVAL_MS = 250;

/**
 * The scanner without the DOM (the tests drive it): ask for the camera, show it, read frames
 * until a QR code means something, then turn the camera off. `stop()` (close, Esc) turns it off
 * at once — also when the camera arrives only after the window was closed.
 */
export function startScanner(options: {
  isSecureContext: boolean;
  getUserMedia:
    ((constraints: MediaStreamConstraints) => Promise<StreamLike>) | undefined;
  /** Show the stream (video.srcObject + play()). */
  attach: (stream: StreamLike) => Promise<void>;
  /** One frame → a QR code's text, or null. */
  readCode: () => Promise<string | null>;
  /** The camera is on: frames are being read. */
  onStarted?: () => void;
  /** Every QR code read; a code or a certificate also ends the scanning. */
  onScanned: (scanned: Scanned) => void;
  onProblem: (problem: CameraProblem) => void;
  wait?: (ms: number) => Promise<void>;
}): { stop: () => void } {
  let stopped = false;
  let stream: StreamLike | null = null;
  const stop = () => {
    stopped = true;
    stopStream(stream);
    stream = null;
  };
  const wait =
    options.wait ??
    ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));

  const before = cameraProblemBeforeStart({
    isSecureContext: options.isSecureContext,
    hasMediaDevices: options.getUserMedia !== undefined,
  });
  if (before !== null || options.getUserMedia === undefined) {
    options.onProblem(before ?? "noCamera");
    return { stop };
  }
  const getUserMedia = options.getUserMedia;

  void (async () => {
    try {
      const got = await getUserMedia(CAMERA_CONSTRAINTS);
      if (stopped) {
        stopStream(got);
        return;
      }
      stream = got;
      await options.attach(got);
    } catch (error) {
      if (!stopped) options.onProblem(cameraProblemOf(error));
      stop();
      return;
    }
    if (stopped) return;
    options.onStarted?.();
    while (!stopped) {
      // A frame that could not be read: the next one.
      const text = await options.readCode().catch(() => null);
      if (stopped) return;
      if (text !== null && text.trim() !== "") {
        const scanned = parseScanned(text);
        if (scanned.kind !== "other") stop();
        options.onScanned(scanned);
        if (stopped) return;
      }
      await wait(SCAN_INTERVAL_MS);
    }
  })();
  return { stop };
}
