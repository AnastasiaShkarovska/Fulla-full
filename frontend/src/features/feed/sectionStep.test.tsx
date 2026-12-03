import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ProductCategory } from "../../api/types";
import type { SectionChoice } from "../../shared/genders";
import { offerStepFirst, stepParams, toggled } from "./sectionChoice";
import { SectionOffer, SectionStepView } from "./SectionStep";

function buttons(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  const found: ReactElement<Record<string, unknown>>[] = [];
  const visit = (current: ReactNode): void => {
    if (Array.isArray(current)) return current.forEach(visit);
    if (!isValidElement<Record<string, unknown>>(current)) return;
    if (current.type === "button") found.push(current);
    visit(current.props.children as ReactNode);
  };
  visit(node);
  return found;
}

const noop = () => undefined;

describe("the step before swiping", () => {
  it("first «Жіноче» / «Чоловіче» / «Все»", () => {
    const onChoose = vi.fn<(choice: SectionChoice) => void>();
    const view = SectionStepView({
      choice: null,
      categories: [],
      selected: [],
      onChoose,
      onToggle: noop,
      onBack: noop,
      onStart: noop,
    });
    const html = renderToString(view);
    expect(html).toContain("Що показати?");
    const all = buttons(view);
    expect(all.map((b) => b.props["data-choice"])).toEqual([
      "women",
      "men",
      "all",
    ]);
    (all[1]!.props.onClick as () => void)();
    expect(onChoose).toHaveBeenCalledWith("men");
  });

  it("then only that section's categories, several or none, and «Почати свайпати»", () => {
    const html = renderToString(
      SectionStepView({
        choice: "men",
        categories: ["shirts", "knitwear"],
        selected: ["shirts"],
        onChoose: noop,
        onToggle: noop,
        onBack: noop,
        onStart: noop,
      }),
    );
    expect(html).toContain("Чоловіче");
    expect(html).toContain("Які категорії?");
    expect(html).toContain('data-category="shirts" aria-pressed="true"');
    expect(html).toContain('data-category="knitwear" aria-pressed="false"');
    expect(html).not.toContain("dresses");
    expect(html).toContain("Почати свайпати");
  });

  it("puts the section and the categories into the URL; «Все» has no section", () => {
    const params = new URLSearchParams("maxPrice=2000&category=dresses");
    expect(stepParams(params, "men", ["shirts", "knitwear"]).toString()).toBe(
      "maxPrice=2000&gender=men&category=shirts&category=knitwear",
    );
    expect(stepParams(params, "all", []).toString()).toBe("maxPrice=2000");
  });

  it("toggles a category in the section's order", () => {
    const order: ProductCategory[] = ["shirts", "knitwear", "trousers"];
    expect(toggled([], "trousers", order)).toEqual(["trousers"]);
    expect(toggled(["trousers"], "shirts", order)).toEqual([
      "shirts",
      "trousers",
    ]);
    expect(toggled(["shirts", "trousers"], "shirts", order)).toEqual([
      "trousers",
    ]);
  });

  it("is offered by itself only before the first choice and not over a link's own filters", () => {
    const none = new URLSearchParams("");
    expect(offerStepFirst(null, none)).toBe(true);
    expect(offerStepFirst("all", none)).toBe(false);
    expect(offerStepFirst("women", none)).toBe(false);
    expect(offerStepFirst(null, new URLSearchParams("gender=men"))).toBe(false);
    expect(offerStepFirst(null, new URLSearchParams("category=dresses"))).toBe(
      false,
    );
  });

  it("the offer above the card has the same three choices", () => {
    const onChoose = vi.fn<(choice: SectionChoice) => void>();
    const offer = SectionOffer({ onChoose });
    expect(renderToString(offer)).toContain("Що показати?");
    const all = buttons(offer);
    (all[2]!.props.onClick as () => void)();
    expect(onChoose).toHaveBeenCalledWith("all");
  });
});
