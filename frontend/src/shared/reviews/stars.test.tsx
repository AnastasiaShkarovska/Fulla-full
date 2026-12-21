import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RatingBadge } from "./RatingBadge";
import {
  ReviewFormView,
  starState,
  type ReviewFormViewProps,
} from "./ReviewFormDialog";
import { StarsLine } from "./ReviewEntry";
import { EMPTY_REVIEW_FORM, ratingForKey } from "./reviewLogic";
import { STAR_PATH, Star, StarRating, starFills } from "./Star";

// The soft review stars: one Star everywhere, the form's states, partial averages.

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

function form(over: Partial<ReviewFormViewProps> = {}) {
  const props: ReviewFormViewProps = {
    titleId: "f",
    values: { ...EMPTY_REVIEW_FORM, rating: 0, text: "" },
    errors: {},
    formError: null,
    editing: false,
    busy: null,
    confirmDelete: false,
    onChange: vi.fn(),
    onSubmit: vi.fn(),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    onHoverRating: vi.fn(),
    ...over,
  };
  const all = elements(ReviewFormView(props));
  const stars = all.filter((element) => element.props.role === "radio");
  return {
    props,
    all,
    stars,
    html: renderToString(<ReviewFormView {...props} />),
  };
}

// Without comments, so a rule's selector is only the selector.
const CSS = readFileSync(
  new URL("./Reviews.module.css", import.meta.url),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector list contains `selector`. */
function rulesOf(selector: string): string {
  const out: string[] = [];
  for (const match of CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selectors = match[1]!.split(",").map((part) => part.trim());
    if (selectors.includes(selector)) out.push(match[2]!);
  }
  return out.join("\n");
}

describe("the soft star", () => {
  it("is the one rounded path in a 24×24 box", () => {
    expect(STAR_PATH.startsWith("M10.79 3.21c.45-1.08 1.98-1.08 2.42 0")).toBe(
      true,
    );
    const html = renderToString(<Star />);
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toContain(`d="${STAR_PATH}"`);
  });

  it("is used everywhere: no text stars left in the review components", () => {
    for (const file of [
      "./ReviewFormDialog.tsx",
      "./ReviewEntry.tsx",
      "./RatingBadge.tsx",
      "./CardReviews.tsx",
      "../../features/cabinet-reviews/BrandReviewsPage.tsx",
    ]) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8")
        // Comments may still name «★ 4.6».
        .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
      expect(source, file).not.toMatch(/>\s*★|"★"|"☆"/);
    }
    expect(
      renderToString(
        <RatingBadge card={{ reviewsCount: 3, ratingAverage: 4.6 }} />,
      ),
    ).toContain(STAR_PATH);
  });
});

describe("the form's stars", () => {
  it("a radiogroup «Оцінка» of 5 radios «N з 5», each a soft star, no text star", () => {
    const { html, stars } = form();
    expect(html).toMatch(/role="radiogroup" aria-labelledby="f-rating"/);
    expect(html).toContain(">Оцінка</legend>");
    expect(stars.map((star) => star.props["aria-label"])).toEqual([
      "1 з 5",
      "2 з 5",
      "3 з 5",
      "4 з 5",
      "5 з 5",
    ]);
    expect(html).not.toContain("★");
    expect(
      html.match(new RegExp(STAR_PATH.slice(0, 20).replace(/\./g, "\\."), "g")),
    ).toHaveLength(5);
  });

  it("hover paints the stars up to the pointer grey (a preview), the rest stay empty", () => {
    expect([1, 2, 3, 4, 5].map((star) => starState(star, 0, 3))).toEqual([
      "preview",
      "preview",
      "preview",
      "empty",
      "empty",
    ]);
    // Over a chosen 5, hovering the 2nd previews 2 grey, not the gold 5.
    expect([1, 2, 3, 4, 5].map((star) => starState(star, 5, 2))).toEqual([
      "preview",
      "preview",
      "empty",
      "empty",
      "empty",
    ]);
    const { stars, props, all } = form({ hoverRating: 3 });
    expect(stars.map((star) => star.props["data-state"])).toEqual([
      "preview",
      "preview",
      "preview",
      "empty",
      "empty",
    ]);
    (stars[3]!.props.onMouseEnter as () => void)();
    expect(props.onHoverRating).toHaveBeenCalledWith(4);
    const group = all.find((element) => element.props.role === "radiogroup")!;
    (group.props.onMouseLeave as () => void)();
    expect(props.onHoverRating).toHaveBeenLastCalledWith(0);
  });

  it("a click sets the rating, shown gold up to it", () => {
    const { stars, props } = form();
    (stars[3]!.props.onClick as () => void)();
    expect(props.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ rating: 4 }),
    );
    const chosen = form({
      values: { ...EMPTY_REVIEW_FORM, rating: 4, text: "" },
    });
    expect(chosen.stars.map((star) => star.props["data-state"])).toEqual([
      "on",
      "on",
      "on",
      "on",
      "empty",
    ]);
    expect(chosen.stars.map((star) => star.props["aria-checked"])).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);
  });

  it("the arrow keys change the rating (Home, End too)", () => {
    expect(ratingForKey(3, "ArrowRight")).toBe(4);
    expect(ratingForKey(3, "ArrowLeft")).toBe(2);
    expect(ratingForKey(5, "ArrowRight")).toBe(1);
    expect(ratingForKey(0, "ArrowRight")).toBe(1);
    const { stars, props } = form({
      values: { ...EMPTY_REVIEW_FORM, rating: 2, text: "" },
    });
    const event = {
      key: "ArrowRight",
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    (stars[1]!.props.onKeyDown as (event: unknown) => void)(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(props.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ rating: 3 }),
    );
  });

  it("no square, frame or outline behind a star in any state; a round gold ring on keyboard focus", () => {
    for (const selector of [
      ".starButton",
      ".starButton:hover:not(:disabled)",
      ".starButton:active:not(:disabled)",
    ]) {
      const rule = rulesOf(selector);
      expect(rule, selector).toMatch(/background:\s*none/);
      expect(rule, selector).toMatch(/border:\s*none/);
      expect(rule, selector).toMatch(/outline:\s*none/);
      expect(rule, selector).toMatch(/box-shadow:\s*none/);
      expect(rule, selector).toMatch(/border-radius:\s*50%/);
    }
    expect(rulesOf(".starButton:focus-visible")).toMatch(
      /outline:[^;]*var\(--star-filled\)/,
    );
    expect(CSS).not.toMatch(/\.starButton:focus\s*[{,]/);
    expect(rulesOf('.starButton[data-state="on"]')).toContain(
      "var(--star-filled)",
    );
    expect(rulesOf('.starButton[data-state="preview"]')).toContain(
      "var(--star-hover)",
    );
    expect(rulesOf(".starButton")).toContain("var(--star-empty)");
  });

  it("the colours are tokens: empty beige, hover grey, chosen gold; a deeper beige in dark and «Для очей»", () => {
    const tokens = readFileSync(
      new URL("../tokens.css", import.meta.url),
      "utf8",
    );
    expect(tokens).toContain("--star-filled: var(--color-gold);");
    expect(tokens).toContain("--star-empty: #e7dfcf;");
    expect(tokens).toContain("--star-hover: #a39d92;");
    const themes = readFileSync(
      new URL("../themes.css", import.meta.url),
      "utf8",
    );
    expect(themes.match(/--star-empty:/g)).toHaveLength(2);
  });
});

describe("showing a rating", () => {
  it("a review's rating: gold full stars and beige empty ones, «4 з 5»", () => {
    const html = renderToString(<StarsLine rating={4} />);
    expect(html).toContain('role="img" aria-label="4 з 5"');
    expect(html.match(/data-fill="1"/g)).toHaveLength(4);
    expect(html.match(/data-fill="0"/g)).toHaveLength(1);
    expect(html).toContain('fill="var(--star-empty)"');
    expect(html).toContain('fill="var(--star-filled)"');
  });

  it("an average of 4.3: the fifth star filled for 0.3, read out «Оцінка 4,3 з 5»", () => {
    expect(starFills(4.3)).toEqual([1, 1, 1, 1, 0.3]);
    expect(starFills(0)).toEqual([0, 0, 0, 0, 0]);
    expect(starFills(7)).toEqual([1, 1, 1, 1, 1]);
    const html = renderToString(<StarRating rating={4.3} average />);
    expect(html).toContain('aria-label="Оцінка 4,3 з 5"');
    expect(html).toContain('data-fill="0.3"');
    // The gold part clipped to 30% of the 24px box.
    expect(html).toMatch(
      /<rect x="0" y="0" width="7\.2(?:0*\d*)?" height="24"/,
    );
  });
});
