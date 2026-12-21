import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { discountTexts as t } from "../messages";
import { PromoField } from "./Discounts";
import { ScanDialogView } from "./ScanDialog";
import {
  cameraProblemOf,
  detectorReader,
  parseScanned,
  startScanner,
  type StreamLike,
} from "./scan";

// «Сканувати» of «Промокод»: the camera reads a QR code of a promo code.

function stream() {
  const stop = vi.fn();
  const value: StreamLike = { getTracks: () => [{ stop }, { stop }] };
  return { value, stop };
}

/** Lets the scanner's promises run. */
const flush = () => new Promise((done) => setTimeout(done, 0));

describe("what a QR code means", () => {
  it("a code, or a link with ?code=, is a promo code (upper case)", () => {
    expect(parseScanned(" fulla10 ")).toEqual({
      kind: "code",
      code: "FULLA10",
    });
    expect(parseScanned("https://fulla.example/cart?code=fulla10")).toEqual({
      kind: "code",
      code: "FULLA10",
    });
    expect(parseScanned("https://fulla.example/?promo=WINTER-25")).toEqual({
      kind: "code",
      code: "WINTER-25",
    });
  });

  it("a certificate link is a certificate; anything else is not a code", () => {
    expect(parseScanned("https://fulla.example/certificate")).toEqual({
      kind: "certificate",
    });
    expect(parseScanned("https://fulla.example/?certificate=ABC")).toEqual({
      kind: "certificate",
    });
    expect(parseScanned("https://example.com/menu")).toEqual({ kind: "other" });
    expect(parseScanned("BEGIN:VCARD Олена")).toEqual({ kind: "other" });
    expect(parseScanned("https://x.example/?code=<script>")).toEqual({
      kind: "other",
    });
  });
});

describe("the scanner", () => {
  it("with a mocked BarcodeDetector puts the code in and applies it, then turns the camera off", async () => {
    const camera = stream();
    const detector = {
      detect: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([
          { rawValue: "https://fulla.example/?code=fulla10" },
        ]),
    };
    const video = {};
    const field = { value: "", applied: [] as string[] };
    // What the checkout does with a scanned code (CheckoutPage: setPromoInput + apply).
    const onScannedCode = (code: string) => {
      field.value = code;
      field.applied.push(code);
    };
    const onProblem = vi.fn();
    startScanner({
      isSecureContext: true,
      getUserMedia: vi.fn().mockResolvedValue(camera.value),
      attach: () => Promise.resolve(),
      readCode: detectorReader(detector, video),
      onScanned: (scanned) => {
        if (scanned.kind === "code") onScannedCode(scanned.code);
      },
      onProblem,
      wait: () => Promise.resolve(),
    });
    for (let i = 0; i < 5; i += 1) await flush();
    expect(detector.detect).toHaveBeenCalledWith(video);
    expect(field).toEqual({ value: "FULLA10", applied: ["FULLA10"] });
    expect(camera.stop).toHaveBeenCalledTimes(2);
    expect(onProblem).not.toHaveBeenCalled();
  });

  it("goes on after a QR code that is not a code", async () => {
    const camera = stream();
    const read = vi
      .fn()
      .mockResolvedValueOnce("https://example.com/menu")
      .mockResolvedValue("FULLA10");
    const seen: string[] = [];
    startScanner({
      isSecureContext: true,
      getUserMedia: () => Promise.resolve(camera.value),
      attach: () => Promise.resolve(),
      readCode: read,
      onScanned: (scanned) => seen.push(scanned.kind),
      onProblem: () => {},
      wait: () => Promise.resolve(),
    });
    for (let i = 0; i < 6; i += 1) await flush();
    expect(seen).toEqual(["other", "code"]);
  });

  it("not https: «лише на захищеному з'єднанні», the camera is never asked", () => {
    const getUserMedia = vi.fn();
    const onProblem = vi.fn();
    startScanner({
      isSecureContext: false,
      getUserMedia,
      attach: () => Promise.resolve(),
      readCode: () => Promise.resolve(null),
      onScanned: () => {},
      onProblem,
    });
    expect(onProblem).toHaveBeenCalledWith("insecure");
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("no camera API → «Камеру не знайдено»; a refusal → «Доступ до камери заборонено»", async () => {
    const onProblem = vi.fn();
    startScanner({
      isSecureContext: true,
      getUserMedia: undefined,
      attach: () => Promise.resolve(),
      readCode: () => Promise.resolve(null),
      onScanned: () => {},
      onProblem,
    });
    expect(onProblem).toHaveBeenLastCalledWith("noCamera");
    startScanner({
      isSecureContext: true,
      getUserMedia: () =>
        Promise.reject(
          Object.assign(new Error("no"), { name: "NotAllowedError" }),
        ),
      attach: () => Promise.resolve(),
      readCode: () => Promise.resolve(null),
      onScanned: () => {},
      onProblem,
    });
    await flush();
    expect(onProblem).toHaveBeenLastCalledWith("denied");
    expect(cameraProblemOf({ name: "NotFoundError" })).toBe("noCamera");
    expect(cameraProblemOf({ name: "NotReadableError" })).toBe("failed");
  });

  it("closing turns the camera off, also when it arrives after the close", async () => {
    const early = stream();
    const scanner = startScanner({
      isSecureContext: true,
      getUserMedia: () => Promise.resolve(early.value),
      attach: () => Promise.resolve(),
      readCode: () => Promise.resolve(null),
      onScanned: () => {},
      onProblem: () => {},
      wait: () => new Promise((done) => setTimeout(done, 1)),
    });
    await flush();
    scanner.stop();
    expect(early.stop).toHaveBeenCalledTimes(2);

    const late = stream();
    let give: (value: StreamLike) => void = () => {};
    const closedFirst = startScanner({
      isSecureContext: true,
      getUserMedia: () => new Promise<StreamLike>((done) => (give = done)),
      attach: () => Promise.resolve(),
      readCode: () => Promise.resolve(null),
      onScanned: () => {},
      onProblem: () => {},
    });
    closedFirst.stop();
    give(late.value);
    await flush();
    expect(late.stop).toHaveBeenCalledTimes(2);
  });
});

describe("the scanner window and the field", () => {
  const dialog = (note: Parameters<typeof ScanDialogView>[0]["note"]) =>
    renderToString(
      <ScanDialogView
        starting={false}
        note={note}
        onClose={() => {}}
        titleId="scan"
      />,
    );

  it("says what went wrong and always has «Закрити»", () => {
    expect(dialog("insecure")).toContain(
      "Сканер працює лише на захищеному з&#x27;єднанні",
    );
    expect(dialog("denied")).toContain(t.scanDenied);
    expect(dialog("noCamera")).toContain(t.scanNoCamera);
    expect(dialog("notCode")).toContain(t.scanNotCode);
    expect(dialog("certificate")).toContain(
      "Сертифікати поки в демо-режимі й не застосовуються до замовлення.",
    );
    for (const note of ["insecure", "denied", null] as const) {
      expect(dialog(note)).toContain(`>${t.scanClose}</button>`);
    }
  });

  it("«Сканувати» is next to «Застосувати» only when the checkout takes a scanned code", () => {
    const field = (onScanned?: (code: string) => void) =>
      renderToString(
        <PromoField
          value=""
          onChange={() => {}}
          applied={null}
          onApply={() => {}}
          onRemove={() => {}}
          error={null}
          onScanned={onScanned}
        />,
      );
    expect(field(() => {})).toContain(`aria-label="${t.promoScanLabel}"`);
    expect(field()).not.toContain(t.promoScanLabel);
  });
});
