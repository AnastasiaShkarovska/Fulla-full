import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import {
  HintDialog,
  HintDialogView,
  KEYBOARD_HINT_QUERY,
  showsKeyboardHint,
} from "./HintDialog";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** All elements of a hook-free tree, depth first. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

/** A matchMedia of a device: a phone (hover: none, pointer: coarse) or a computer. */
function fakeMatchMedia(device: "phone" | "computer") {
  return vi.fn((query: string) => ({
    matches: device === "computer" && query === KEYBOARD_HINT_QUERY,
  }));
}

/** Renders the hint the way HintDialog does on that device. */
function renderOn(device: "phone" | "computer") {
  const onClose = vi.fn();
  const matchMedia = fakeMatchMedia(device);
  const props = {
    open: true,
    onClose,
    showKeyboard: showsKeyboardHint(matchMedia),
  };
  return {
    html: renderToString(<HintDialogView {...props} />),
    all: elements(HintDialogView(props)),
    onClose,
    matchMedia,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HintDialog", () => {
  it("asks for a mouse/trackpad, not for a screen width", () => {
    expect(KEYBOARD_HINT_QUERY).toBe("(hover: hover) and (pointer: fine)");
    const { matchMedia } = renderOn("phone");
    expect(matchMedia).toHaveBeenCalledWith(KEYBOARD_HINT_QUERY);
  });

  it("has no keyboard block on a phone (hover: none)", () => {
    const { html } = renderOn("phone");
    expect(html).not.toContain("<kbd");
    expect(html).not.toContain("Клавіатура");
  });

  it("shows the keys as <kbd> on a computer", () => {
    const { html } = renderOn("computer");
    expect(html).toContain("Клавіатура");
    expect(html.match(/<kbd/g)).toHaveLength(6);
    for (const shown of ["←", "→", "Пробіл", "O", "⌫", "Ctrl/Cmd+Z"]) {
      expect(html).toContain(`<span aria-hidden="true">${shown}</span>`);
    }
    for (const text of [
      "не сьогодні",
      "подобається",
      "подробиці",
      "сайт бренду",
      "назад",
    ]) {
      expect(html).toContain(text);
    }
    // A screen reader hears the name of each key.
    expect(html).toContain("стрілка вліво");
    expect(html).toContain("Ctrl або Cmd плюс Z");
  });

  it("renders without the keyboard block on the server (no matchMedia)", () => {
    const html = renderToString(<HintDialog open onClose={() => {}} />);
    expect(html).not.toContain("<kbd");
  });

  it("has the short title and five rows with hidden icons", () => {
    const { all, html } = renderOn("phone");
    expect(html).toContain(">Як це працює</h2>");
    const rows = all.filter(
      (element) =>
        element.type === "li" &&
        elements(element.props.children).some(
          (child) => child.type === "strong",
        ),
    );
    const texts = rows.map((row) =>
      renderToString(row).replace(/<[^>]+>/g, ""),
    );
    expect(texts).toEqual([
      "Вправо — подобається",
      "Вліво — не сьогодні",
      "Натисніть на картку — подробиці",
      "Двічі натисніть на картку — одразу в кошик",
      "Стрілка назад — повернути попередню",
    ]);
    for (const row of rows) {
      expect(renderToString(row)).toMatch(/<strong>/);
      expect(renderToString(row)).toMatch(/aria-hidden="true"><svg/);
    }
    expect(html).not.toContain("до 5 карток");
    expect(html).not.toContain("Кнопки збоку");
  });

  it("«Зрозуміло» and the cross close the hint", () => {
    const { all, onClose } = renderOn("computer");
    const gotIt = all.find(
      (element) =>
        element.type === "button" && element.props.children === "Зрозуміло",
    );
    expect(gotIt).toBeDefined();
    (gotIt?.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledOnce();

    const cross = all.find(
      (element) =>
        element.type === "button" &&
        element.props["aria-label"] === "Закрити підказку",
    );
    (cross?.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("is a dialog labelled by its title; a click on the backdrop closes it", () => {
    const { all, html, onClose } = renderOn("phone");
    expect(html).toMatch(/^<dialog[^>]*aria-labelledby="feed-hint-title"/);
    expect(html).toContain('id="feed-hint-title"');
    const dialog = all[0];
    const onClick = dialog?.props.onClick as (e: object) => void;
    const self = {};
    onClick({ target: {}, currentTarget: self });
    expect(onClose).not.toHaveBeenCalled();
    onClick({ target: self, currentTarget: self });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
