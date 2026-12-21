import { useEffect, useId, useRef, useState, type Ref } from "react";
import { discountTexts as t } from "../messages";
import { handleCancelEvent, isBackdropClick, openModal } from "../modalControl";
import styles from "./codeDialogs.module.css";
import {
  detectorReader,
  startScanner,
  type CameraProblem,
  type DetectorLike,
} from "./scan";

/** What the window says under the camera. */
export type ScanNote = CameraProblem | "notCode" | "certificate" | null;

const NOTE_TEXT: Record<Exclude<ScanNote, null>, string> = {
  insecure: t.scanInsecure,
  noCamera: t.scanNoCamera,
  denied: t.scanDenied,
  failed: t.scanFailed,
  notCode: t.scanNotCode,
  certificate: t.scanCertificate,
};

/** A note that ends the scanning: the camera is off, only «Закрити» is left. */
function isFinal(note: ScanNote): boolean {
  return note !== null && note !== "notCode";
}

/**
 * The scanner window, without hooks (the tests read it in node): the camera picture, «Наведи
 * камеру на QR-код», a note (no camera, not https, not a code, a certificate) and «Закрити».
 */
export function ScanDialogView({
  starting,
  note,
  onClose,
  titleId,
  dialogRef,
  videoRef,
  closeRef,
}: {
  starting: boolean;
  note: ScanNote;
  onClose: () => void;
  titleId: string;
  dialogRef?: Ref<HTMLDialogElement>;
  videoRef?: Ref<HTMLVideoElement>;
  closeRef?: Ref<HTMLButtonElement>;
}) {
  const final = isFinal(note);
  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-scan-dialog=""
      onCancel={(event) => handleCancelEvent(event, onClose)}
      onClick={(event) => {
        if (isBackdropClick(event)) onClose();
      }}
    >
      <div className={styles.content}>
        <h2 id={titleId} className={styles.title}>
          {t.scanTitle}
        </h2>
        <p className={styles.muted}>{t.scanHint}</p>
        <video
          ref={videoRef}
          className={
            final ? `${styles.video} ${styles.videoHidden}` : styles.video
          }
          muted
          playsInline
          aria-hidden="true"
        />
        {starting && !final && (
          <p className={styles.muted} role="status">
            {t.scanStarting}
          </p>
        )}
        {note !== null && (
          <p
            className={note === "certificate" ? styles.muted : styles.problem}
            role="alert"
            data-scan-note={note}
          >
            {NOTE_TEXT[note]}
          </p>
        )}
        <div className={styles.actions}>
          <button
            ref={closeRef}
            type="button"
            className={styles.button}
            onClick={onClose}
          >
            {t.scanClose}
          </button>
        </div>
      </div>
    </dialog>
  );
}

type BarcodeDetectorCtor = new (options: { formats: string[] }) => DetectorLike;

/** One frame of the video → a QR code's text: BarcodeDetector where the browser has it, else jsQR. */
function frameReader(video: HTMLVideoElement): () => Promise<string | null> {
  const Detector = (window as { BarcodeDetector?: BarcodeDetectorCtor })
    .BarcodeDetector;
  if (Detector !== undefined) {
    return detectorReader(new Detector({ formats: ["qr_code"] }), video);
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  // Safari and older browsers: jsQR, loaded only when it is needed.
  const jsQr = import("jsqr").then((module) => module.default);
  return async () => {
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (context === null || width === 0 || height === 0) return null;
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    return (await jsQr)(image.data, width, height)?.data ?? null;
  };
}

/**
 * «Сканувати» of «Промокод»: the back camera reads a QR code; a code (or a link with ?code=)
 * goes to `onCode` and the window closes. A certificate is a demo for now: it says so. Close,
 * Esc and the backdrop always close it, and the camera goes off.
 */
export function ScanDialog({
  onCode,
  onClose,
}: {
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [starting, setStarting] = useState(true);
  const [note, setNote] = useState<ScanNote>(null);
  // The latest callbacks, so the camera is asked for once per opening.
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const active = document.activeElement;
    return openModal(
      dialog,
      active instanceof HTMLElement ? active : null,
      closeRef.current,
    );
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (video === null) return;
    const media = navigator.mediaDevices as MediaDevices | undefined;
    const scanner = startScanner({
      isSecureContext: window.isSecureContext,
      getUserMedia:
        media?.getUserMedia === undefined
          ? undefined
          : (constraints) => media.getUserMedia(constraints),
      attach: async (stream) => {
        video.srcObject = stream as MediaStream;
        await video.play();
      },
      readCode: frameReader(video),
      onStarted: () => setStarting(false),
      onScanned: (scanned) => {
        if (scanned.kind === "code") onCodeRef.current(scanned.code);
        else
          setNote(scanned.kind === "certificate" ? "certificate" : "notCode");
      },
      onProblem: (problem) => {
        setStarting(false);
        setNote(problem);
      },
    });
    return () => {
      scanner.stop();
      video.srcObject = null;
    };
  }, []);

  return (
    <ScanDialogView
      starting={starting}
      note={note}
      onClose={onClose}
      titleId={titleId}
      dialogRef={dialogRef}
      videoRef={videoRef}
      closeRef={closeRef}
    />
  );
}
