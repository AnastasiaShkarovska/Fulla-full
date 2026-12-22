import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import * as en from "../../shared/messages.en";
import { swipeGuideTexts as t } from "../../shared/messages";
import * as uk from "../../shared/messages.uk";
import { openModal } from "../../shared/modalControl";
import {
  SWIPE_GUIDE_LINES,
  SwipeGuideButton,
  SwipeGuideView,
} from "./SwipeGuideDialog";

// /feed: the third round button «Як працює свайп-стрічка» and its window.

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** All elements of a hook-free tree, depth first. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const byText = (all: ReactElement<AnyProps>[], text: string) =>
  all.find(
    (element) =>
      element.type === "button" &&
      elements(element.props.children).length === 0 &&
      element.props.children === text,
  );

describe("the button", () => {
  it("is a round button like «?» with its aria-label, a tooltip and the hand icon", () => {
    const html = renderToString(<SwipeGuideButton onOpen={() => {}} />);
    expect(html).toContain('aria-label="Як працює свайп-стрічка"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toMatch(/class="[^"]*hintButton/);
    expect(html).toContain("<svg");
    expect(html).toMatch(/hintTooltip[^>]*>Як працює свайп-стрічка</);
  });

  it("hands the pressed button over, so the focus can go back to it", () => {
    const onOpen = vi.fn();
    const button = elements(SwipeGuideButton({ onOpen })).find(
      (element) => element.type === "button",
    )!;
    const target = { focus: vi.fn() };
    (button.props.onClick as (event: unknown) => void)({
      currentTarget: target,
    });
    expect(onOpen).toHaveBeenCalledWith(target);
  });

  it("stands third beside ✦ and «?» on /feed, also in the row above the card (✦ ? 👆)", () => {
    const page = readFileSync(
      new URL("./FeedPage.tsx", import.meta.url),
      "utf8",
    );
    const hint = page.indexOf("<QuestionIcon />");
    const guide = page.indexOf("<SwipeGuideButton", hint);
    expect(hint).toBeGreaterThan(0);
    expect(guide).toBeGreaterThan(hint);
    // Above the card (phone and tablet): ✦, then «?», then 👆.
    expect(page).toMatch(
      /<PersonalButton empty=\{empty\} on=\{on\} onToggle=\{onToggle\} \/>\s*<span className=\{styles\.hintItem\}>[\s\S]*?onClick=\{onHint\}[\s\S]*?<\/span>\s*<\/span>\s*<SwipeGuideButton/,
    );
  });
});

describe("the window", () => {
  const render = () => {
    const onClose = vi.fn();
    const tree = SwipeGuideView({ onClose });
    return {
      onClose,
      tree,
      all: elements(tree),
      html: renderToString(<SwipeGuideView onClose={onClose} />),
    };
  };

  it("is a dialog named by its title, with every line and «Почати свайпати»", () => {
    const { html } = render();
    expect(html).toMatch(/<dialog[^>]*aria-labelledby="swipe-guide-title"/);
    expect(html).toContain(`id="swipe-guide-title"`);
    expect(html).toContain(t.title);
    expect(SWIPE_GUIDE_LINES).toHaveLength(5);
    for (const line of SWIPE_GUIDE_LINES) {
      expect(html).toContain(line.replace(/'/g, "&#x27;"));
    }
    expect(html.match(/<li/g)).toHaveLength(5);
    expect(html).toContain(">Почати свайпати</button>");
  });

  it("✕ and «Почати свайпати» close it", () => {
    const { all, onClose } = render();
    const close = all.find(
      (element) => element.props["aria-label"] === t.close,
    )!;
    (close.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(1);
    (byText(all, t.start)!.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("Esc closes it through the page (the browser's own close is stopped)", () => {
    const { tree, onClose } = render();
    const event = { preventDefault: vi.fn() };
    (tree.props.onCancel as (event: unknown) => void)(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a click on the backdrop closes it, a click inside does not", () => {
    const { tree, onClose } = render();
    const onClick = tree.props.onClick as (event: unknown) => void;
    onClick({ target: "child", currentTarget: "dialog" });
    expect(onClose).not.toHaveBeenCalled();
    onClick({ target: "dialog", currentTarget: "dialog" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opens with the focus inside and gives it back to the button when it closes", () => {
    const dialog = { open: false, showModal: vi.fn(), close: vi.fn() };
    dialog.showModal.mockImplementation(() => (dialog.open = true));
    const opener = { focus: vi.fn() };
    const start = { focus: vi.fn() };
    const cleanup = openModal(dialog, opener, start);
    expect(dialog.showModal).toHaveBeenCalled();
    expect(start.focus).toHaveBeenCalled();
    cleanup();
    expect(dialog.close).toHaveBeenCalled();
    expect(opener.focus).toHaveBeenCalled();
  });
});

describe("the texts", () => {
  it("every line is its own key, in Ukrainian and English", () => {
    const keys = [
      "open",
      "title",
      "lineSwipe",
      "lineLearns",
      "lineSettings",
      "lineMix",
      "lineFavorites",
      "start",
      "close",
    ] as const;
    for (const key of keys) {
      expect(uk.swipeGuideTexts[key]).toBeTruthy();
      expect(en.swipeGuideTexts[key]).toBeTruthy();
      expect(en.swipeGuideTexts[key]).not.toBe(uk.swipeGuideTexts[key]);
    }
    expect(uk.swipeGuideTexts.title).toBe("Як працює свайп-стрічка");
    expect(uk.swipeGuideTexts.start).toBe("Почати свайпати");
  });

  it("promises nothing the feed does not do", () => {
    const all = Object.values(uk.swipeGuideTexts).join(" ");
    // Likes / skips teach the brand only (brandAffinity.ts), not colours or fits.
    expect(all).not.toMatch(/кольори й фасони, які ти лайкаєш/);
    // The boosts are small (×1.3–1.5): no «nothing missed».
    expect(all).not.toMatch(/нічого не пропуст/);
  });
});
