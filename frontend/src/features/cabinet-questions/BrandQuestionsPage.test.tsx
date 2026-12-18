import { describe, expect, it } from "vitest";
import { renderToString as render } from "react-dom/server";

const renderToString = (node: Parameters<typeof render>[0]) =>
  render(node).replaceAll("<!-- -->", "");
import type { QuestionSummary, QuestionThread } from "../../api/types";
import {
  BrandQuestionItem,
  QuestionsNavLabel,
  canMakePublic,
  filterOf,
  tabCount,
} from "./BrandQuestionsPage";

function summary(over: Partial<QuestionSummary> = {}): QuestionSummary {
  return {
    id: "t1",
    product: { id: "p1", name: "Светр", priceUah: 2400, brandName: "Lileya" },
    topic: "STOCK",
    status: "OPEN",
    isPublic: false,
    askedBy: null,
    lastMessage: "Є M?",
    lastAuthor: "BUYER",
    unread: true,
    overdue: false,
    messagesCount: 1,
    createdAt: "2026-12-10T10:00:00Z",
    updatedAt: "2026-12-10T10:00:00Z",
    ...over,
  };
}

describe("«Питання» of the brand cabinet", () => {
  it("has a badge of the questions waiting for an answer", () => {
    expect(renderToString(<QuestionsNavLabel count={0} />)).toBe("Питання");
    const html = renderToString(<QuestionsNavLabel count={3} />);
    expect(html).toContain(">3<");
    expect(html).toContain("3 питання без відповіді");
  });

  it("highlights a question waiting over 24 hours", () => {
    const late = renderToString(
      <BrandQuestionItem
        question={summary({ overdue: true })}
        current={false}
        onOpen={() => {}}
      />,
    );
    expect(late).toContain('data-overdue="true"');
    expect(late).toContain("Понад 24 год без відповіді");
    const fresh = renderToString(
      <BrandQuestionItem question={summary()} current onOpen={() => {}} />,
    );
    expect(fresh).not.toContain("Понад 24 год");
    expect(fresh).toContain('aria-current="true"');
    expect(fresh).toContain("Покупець · Наявність");
  });

  it("has the tabs «Нові» / «Відповіли» / «Закриті»", () => {
    expect(filterOf(null)).toBe("NEW");
    expect(filterOf("CLOSED")).toBe("CLOSED");
    expect(filterOf("x")).toBe("NEW");
    const counts = { open: 2, answered: 5, closed: 1, overdue: 1 };
    expect(tabCount(counts, "NEW")).toBe(2);
    expect(tabCount(counts, "ANSWERED")).toBe(5);
    expect(tabCount(undefined, "CLOSED")).toBeNull();
  });

  it("allows «Показати всім» only with a visible answer of the brand", () => {
    const base = {
      id: "m",
      text: "x",
      mine: false,
      reportedByMe: false,
      createdAt: "2026-12-10T10:00:00Z",
    };
    const thread = (messages: QuestionThread["messages"]) =>
      ({ messages }) as QuestionThread;
    expect(
      canMakePublic(thread([{ ...base, author: "BUYER", hidden: false }])),
    ).toBe(false);
    expect(
      canMakePublic(thread([{ ...base, author: "BRAND", hidden: true }])),
    ).toBe(false);
    expect(
      canMakePublic(thread([{ ...base, author: "BRAND", hidden: false }])),
    ).toBe(true);
  });
});
