import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { feedTexts } from "../messages";
import {
  DOUBLE_TAP_MS,
  createCardTap,
  NO_FLIP_SELECTOR,
  TAP_MAX_DURATION,
  TAP_MAX_MOVE,
  type TapClick,
} from "./cardTap";

/** A stand-in for event.target: `closest` matches when the element is one of `inside`. */
function target(...inside: string[]): TapClick["target"] {
  return {
    closest: (selector: string) =>
      inside.some((tag) => selector.split(", ").includes(tag)) ? {} : null,
  };
}

const PHOTO = target(); // the photo, name, price… — no control around them

/** A card whose taps flip a local `flipped`, like FeedPage does. */
function setup(options: { active?: boolean; selection?: boolean } = {}) {
  let flipped = false;
  const onFlip = vi.fn(() => {
    flipped = !flipped;
  });
  const tap = createCardTap({ hasSelection: () => options.selection ?? false });
  const context = { active: options.active ?? true, onFlip };
  /** Press at (x, y) and release after moving by (dx, dy) and `ms`. */
  function press(
    on: TapClick["target"],
    { dx = 0, dy = 0, ms = 80 }: { dx?: number; dy?: number; ms?: number } = {},
  ) {
    tap.pointerDown({ clientX: 100, clientY: 200, timeStamp: 1000 });
    if (Math.abs(dx) > 3) tap.dragStart(); // motion starts the drag after a few px
    return tap.click(
      {
        clientX: 100 + dx,
        clientY: 200 + dy,
        timeStamp: 1000 + ms,
        target: on,
      },
      context,
    );
  }
  return { tap, context, onFlip, press, isFlipped: () => flipped };
}

describe("a tap anywhere on the swipe card flips it", () => {
  it("a click on the photo flips it, a second click turns it back", () => {
    const { press, isFlipped, onFlip } = setup();
    expect(press(PHOTO)).toBe(true);
    expect(isFlipped()).toBe(true);
    expect(press(PHOTO)).toBe(true); // on the back side now
    expect(isFlipped()).toBe(false);
    expect(onFlip).toHaveBeenCalledTimes(2);
  });

  it("a drag of 50 px swipes and does not flip", () => {
    const { press, onFlip } = setup();
    expect(press(PHOTO, { dx: 50 })).toBe(false);
    expect(onFlip).not.toHaveBeenCalled();
  });

  it("only a short press that barely moved is a tap", () => {
    const { press, onFlip } = setup();
    expect(press(PHOTO, { dx: 5, dy: 0 })).toBe(false); // motion already dragging
    expect(press(PHOTO, { dy: TAP_MAX_MOVE })).toBe(false); // vertical, no drag
    expect(press(PHOTO, { ms: TAP_MAX_DURATION })).toBe(false); // long press
    expect(press(PHOTO, { dy: 3, ms: TAP_MAX_DURATION - 1 })).toBe(true);
    expect(onFlip).toHaveBeenCalledTimes(1);
  });

  it("«Перевернути» flips exactly once: by itself, not again by the card", () => {
    const { press, onFlip } = setup();
    const ownButtonFlip = vi.fn(); // ProductCard's onClick of «Перевернути»
    ownButtonFlip();
    expect(press(target("button"))).toBe(false);
    expect(onFlip).not.toHaveBeenCalled();
    expect(ownButtonFlip).toHaveBeenCalledTimes(1);
  });

  it("«Перейти на сайт бренду» (a link) and other controls on the back do not flip", () => {
    const { press, onFlip } = setup();
    expect(press(target("a"))).toBe(false);
    expect(press(target("button"))).toBe(false);
    expect(press(target("[data-no-flip]"))).toBe(false);
    expect(onFlip).not.toHaveBeenCalled();
    for (const tag of ["a", "button", "input", "select", "textarea"]) {
      expect(NO_FLIP_SELECTOR.split(", ")).toContain(tag);
    }
    // The card is itself role="button": that must not count as a control around the click.
    expect(NO_FLIP_SELECTOR).not.toContain("role");
  });

  it("never flips while the card flies off after a swipe", () => {
    const { press, onFlip } = setup({ active: false });
    expect(press(PHOTO)).toBe(false);
    expect(onFlip).not.toHaveBeenCalled();
  });

  it("selecting text, scrolling the description or a cancelled touch is not a tap", () => {
    expect(setup({ selection: true }).press(PHOTO)).toBe(false);

    const { tap, context, onFlip } = setup();
    tap.pointerDown({ clientX: 0, clientY: 0, timeStamp: 0 });
    tap.scroll();
    tap.click(
      { clientX: 0, clientY: 0, timeStamp: 50, target: PHOTO },
      context,
    );

    tap.pointerDown({ clientX: 0, clientY: 0, timeStamp: 100 });
    tap.pointerCancel();
    tap.click(
      { clientX: 0, clientY: 0, timeStamp: 150, target: PHOTO },
      context,
    );

    // A click without a press (keyboard Enter on a control) is not a tap either.
    tap.click(
      { clientX: 0, clientY: 0, timeStamp: 200, target: PHOTO },
      context,
    );
    expect(onFlip).not.toHaveBeenCalled();
  });

  it("the card shows a pointer cursor, and the hint says it can be tapped", () => {
    const css = readFileSync("src/features/feed/FeedPage.module.css", "utf8");
    const rule = css.match(/\n\.swipeCard \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("cursor: pointer;");
    expect(feedTexts.hintLines.map((line) => line.action)).toContain(
      "Натисніть на картку",
    );
  });

  describe("double tap (the swipe feed: «в кошик»)", () => {
    afterEach(() => vi.useRealTimers());
    const press = (tap: ReturnType<typeof createCardTap>, at: number) =>
      tap.pointerDown({ clientX: 10, clientY: 10, timeStamp: at });

    it("two quick taps put it in the cart and never flip", () => {
      vi.useFakeTimers();
      const onFlip = vi.fn();
      const onDoubleTap = vi.fn();
      const tap = createCardTap();
      press(tap, 0);
      tap.click(
        { clientX: 10, clientY: 10, timeStamp: 50, target: PHOTO },
        { active: true, onFlip, onDoubleTap },
      );
      press(tap, 150);
      tap.click(
        { clientX: 12, clientY: 11, timeStamp: 200, target: PHOTO },
        { active: true, onFlip, onDoubleTap },
      );
      vi.advanceTimersByTime(DOUBLE_TAP_MS * 2);
      expect(onDoubleTap).toHaveBeenCalledTimes(1);
      expect(onFlip).not.toHaveBeenCalled();
    });

    it("one tap still flips, after the double-tap wait", () => {
      vi.useFakeTimers();
      const onFlip = vi.fn();
      const tap = createCardTap();
      press(tap, 0);
      tap.click(
        { clientX: 10, clientY: 10, timeStamp: 50, target: PHOTO },
        { active: true, onFlip, onDoubleTap: vi.fn() },
      );
      expect(onFlip).not.toHaveBeenCalled();
      vi.advanceTimersByTime(DOUBLE_TAP_MS);
      expect(onFlip).toHaveBeenCalledTimes(1);
    });

    it("the hint tells about it", () => {
      expect(feedTexts.hintLines.map((line) => line.text)).toContain(
        "одразу в кошик",
      );
    });
  });
});
