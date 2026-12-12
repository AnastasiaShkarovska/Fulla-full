import { describe, expect, it } from "vitest";
import {
  clampScroll,
  closesOnKey,
  COLLAPSE_SCROLL_PX,
  compactFromY,
  MIN_COMPACT_Y,
  COMPACT_AFTER_PX,
  FULL_BEFORE_PX,
  headerReducer,
  initialHeaderState,
  INITIAL_HEADER_STATE,
  isPinnedPath,
  type HeaderEvent,
  type HeaderState,
} from "./headerState";

const MAX_Y = 5000;
const scroll = (y: number): HeaderEvent => ({
  type: "scroll",
  y,
  maxY: MAX_Y,
});

function run(events: HeaderEvent[], from = INITIAL_HEADER_STATE): HeaderState {
  return events.reduce(headerReducer, from);
}

const compact = run([scroll(600)]);
const expandedAt = (y: number) => run([{ type: "toggle", y }], compact);

describe("headerReducer: full ↔ compact by window.scrollY with hysteresis", () => {
  it("starts with the full header", () => {
    expect(INITIAL_HEADER_STATE.mode).toBe("full");
  });

  it("shows the bar only after more than 80px of scrolling", () => {
    expect(COMPACT_AFTER_PX).toBe(80);
    expect(run([scroll(COMPACT_AFTER_PX)]).mode).toBe("full");
    expect(run([scroll(COMPACT_AFTER_PX + 1)]).mode).toBe("compact");
  });

  it("goes back to the full header only below 40px", () => {
    expect(FULL_BEFORE_PX).toBe(40);
    expect(run([scroll(FULL_BEFORE_PX)], compact).mode).toBe("compact");
    expect(run([scroll(FULL_BEFORE_PX - 1)], compact).mode).toBe("full");
    expect(run([scroll(0)], expandedAt(500)).mode).toBe("full");
  });

  it("does not flip when the scroll position hovers around a threshold", () => {
    // around the bar's threshold (80): one switch when past it, none back
    const nearDown = [76, 82, 79, 81, 76, 82, 77].map(scroll);
    let state = INITIAL_HEADER_STATE;
    const modes = nearDown.map(
      (event) => (state = headerReducer(state, event)).mode,
    );
    expect(modes).toEqual([
      "full",
      "compact",
      "compact",
      "compact",
      "compact",
      "compact",
      "compact",
    ]);

    // scrolling up around both thresholds: compact until below 40px, then full, once
    const nearUp = [78, 64, 52, 41, 160, 45, 70, 40, 39, 60, 79, 3].map(scroll);
    state = compact;
    const up = nearUp.map(
      (event) => (state = headerReducer(state, event)).mode,
    );
    expect(up.indexOf("full")).toBe(8);
    expect(up.slice(8).every((mode) => mode === "full")).toBe(true);
  });

  it("treats rubber-band overscroll as the edge of the page", () => {
    // below 0 at the top: the full header, from any state
    expect(run([scroll(-70)], compact).mode).toBe("full");
    expect(run([scroll(-70)]).mode).toBe("full");
    // past the end at the bottom: still the bar, never a flip
    expect(run([scroll(MAX_Y + 90)], compact).mode).toBe("compact");
    expect(clampScroll(-40, MAX_Y)).toBe(0);
    expect(clampScroll(MAX_Y + 40, MAX_Y)).toBe(MAX_Y);
    expect(clampScroll(Number.NaN, MAX_Y)).toBe(0);
  });

  it("returns the same object when nothing changes (no re-render)", () => {
    expect(headerReducer(compact, scroll(900))).toBe(compact);
    expect(headerReducer(INITIAL_HEADER_STATE, scroll(3))).toBe(
      INITIAL_HEADER_STATE,
    );
  });
});

describe("headerReducer: the expanded header", () => {
  it("opens and closes the header with the arrow", () => {
    const open = expandedAt(600);
    expect(open.mode).toBe("expanded");
    expect(run([{ type: "toggle", y: 600 }], open).mode).toBe("compact");
  });

  it("ignores the arrow when there is no bar", () => {
    expect(run([{ type: "toggle", y: 0 }]).mode).toBe("full");
  });

  it("closes on Esc, a click outside or another page (collapse)", () => {
    expect(run([{ type: "collapse" }], expandedAt(600)).mode).toBe("compact");
    expect(run([{ type: "collapse" }])).toBe(INITIAL_HEADER_STATE);
  });

  it(`closes after scrolling down more than ${COLLAPSE_SCROLL_PX}px`, () => {
    const open = expandedAt(600);
    expect(run([scroll(600 + COLLAPSE_SCROLL_PX)], open).mode).toBe("expanded");
    expect(run([scroll(600 + COLLAPSE_SCROLL_PX + 1)], open).mode).toBe(
      "compact",
    );
  });

  it("counts the scroll from the lowest point after scrolling up", () => {
    const state = run([scroll(500), scroll(530)], expandedAt(600));
    expect(state).toEqual({ mode: "expanded", anchorY: 500, pinned: false });
    expect(run([scroll(541)], state).mode).toBe("compact");
  });
});

describe("closesOnKey", () => {
  it("Esc closes the expanded header", () => {
    expect(closesOnKey("expanded", "Escape", false)).toBe(true);
  });

  it("Esc first closes a menu or list open inside it", () => {
    expect(closesOnKey("expanded", "Escape", true)).toBe(false);
  });

  it("other keys and other states do nothing", () => {
    expect(closesOnKey("expanded", "Enter", false)).toBe(false);
    expect(closesOnKey("compact", "Escape", false)).toBe(false);
    expect(closesOnKey("full", "Escape", false)).toBe(false);
  });
});

describe("headerReducer: a page shorter than the full header (/account on a laptop)", () => {
  // Measured on /account at 1440×1000: the full header is 138px, the page scrolls only 77px.
  const short = (y: number, maxY = 77): HeaderEvent => ({
    type: "scroll",
    y,
    maxY,
  });

  it("scrolled to its end the header folds into the bar, and comes back at the top", () => {
    expect(run([short(40)]).mode).toBe("full");
    const folded = run([short(40), short(77)]);
    expect(folded.mode).toBe("compact");
    // The arrow opens and closes it, both ways.
    const opened = headerReducer(folded, { type: "toggle", y: 77 });
    expect(opened.mode).toBe("expanded");
    expect(headerReducer(opened, { type: "toggle", y: 77 }).mode).toBe(
      "compact",
    );
    // Back up: the bar stays until the top, then the full header returns.
    expect(run([short(60), short(FULL_BEFORE_PX)], folded).mode).toBe(
      "compact",
    );
    expect(run([short(FULL_BEFORE_PX - 1)], folded).mode).toBe("full");
    expect(run([short(0)], folded).mode).toBe("full");
  });

  it("never sticks: down and up again any number of times", () => {
    let state = INITIAL_HEADER_STATE;
    for (let round = 0; round < 3; round += 1) {
      state = run([short(77)], state);
      expect(state.mode).toBe("compact");
      state = run([short(0)], state);
      expect(state.mode).toBe("full");
    }
  });

  it("a page that barely scrolls keeps the full header (the hysteresis band stays)", () => {
    expect(compactFromY(10)).toBe(MIN_COMPACT_Y);
    expect(run([short(10, 10)]).mode).toBe("full");
    // A long page: the threshold is just past 80px.
    expect(compactFromY(5000)).toBe(COMPACT_AFTER_PX + 1);
  });
});

describe("headerReducer: /cart and /checkout keep the bar (pinned)", () => {
  const pin = (pinned: boolean, y = 0, maxY = MAX_Y): HeaderEvent => ({
    type: "pin",
    pinned,
    y,
    maxY,
  });
  const cart = initialHeaderState("/cart");

  it("only the cart, checkout, the feed and «Вподобане» are pinned", () => {
    expect(isPinnedPath("/cart")).toBe(true);
    expect(isPinnedPath("/checkout")).toBe(true);
    expect(isPinnedPath("/feed")).toBe(true);
    expect(isPinnedPath("/favorites")).toBe(true);
    for (const path of ["/", "/account", "/checkout/return", "/feed/x"])
      expect(isPinnedPath(path)).toBe(false);
    expect(initialHeaderState("/")).toBe(INITIAL_HEADER_STATE);
  });

  it("starts with the bar and stays the bar at the top and anywhere on the page", () => {
    expect(cart).toEqual({ mode: "compact", anchorY: 0, pinned: true });
    expect(run([scroll(0)], cart)).toBe(cart);
    expect(run([scroll(600), scroll(10), scroll(0)], cart)).toBe(cart);
    expect(run([{ type: "scroll", y: 30, maxY: 30 }], cart)).toBe(cart);
  });

  it("the arrow opens the full header over the page; Esc or scrolling down closes it to the bar", () => {
    const open = run([{ type: "toggle", y: 0 }], cart);
    expect(open).toEqual({ mode: "expanded", anchorY: 0, pinned: true });
    expect(run([{ type: "collapse" }], open)).toEqual(cart);
    expect(run([scroll(COLLAPSE_SCROLL_PX + 1)], open)).toEqual(cart);
    // Scrolled back to the top: still the bar, never the full header in the flow.
    expect(run([scroll(COLLAPSE_SCROLL_PX + 1), scroll(0)], open).mode).toBe(
      "compact",
    );
  });

  it("another page: going to the cart pins the bar, leaving it follows the new page's scroll", () => {
    expect(run([pin(true)])).toEqual(cart);
    expect(run([pin(true, 900)], compact)).toEqual(cart);
    // Left at the top: the full header; left further down: the bar, by the ordinary rules.
    expect(run([pin(false, 0)], cart)).toBe(INITIAL_HEADER_STATE);
    expect(run([pin(false, 900)], cart)).toEqual({
      mode: "compact",
      anchorY: 0,
      pinned: false,
    });
    expect(run([pin(false, 900), scroll(0)], cart)).toBe(INITIAL_HEADER_STATE);
    // Nothing changes on a page of the same kind.
    expect(run([pin(true)], cart)).toBe(cart);
    expect(run([pin(false)])).toBe(INITIAL_HEADER_STATE);
  });
});
