import { describe, expect, it } from "vitest";
import { renderToString as render } from "react-dom/server";

const renderToString = (node: Parameters<typeof render>[0]) =>
  render(node).replaceAll("<!-- -->", "");
import { readFileSync } from "node:fs";
import type { QuestionSummary } from "../../api/types";
import {
  BrandQuestionItem,
  QuestionsNavLabel,
  filterOf,
  tabCount,
  topicLabel,
} from "./BrandQuestionsPage";

function summary(over: Partial<QuestionSummary> = {}): QuestionSummary {
  return {
    id: "t1",
    product: {
      id: "p1",
      name: "Светр",
      photoUrl: "https://cdn.example.com/p.jpg",
      priceUah: 2400,
      brandName: "Lileya",
    },
    topic: "STOCK",
    status: "OPEN",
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

describe("«Питання покупців» of the brand cabinet", () => {
  it("has a badge of the questions waiting for an answer", () => {
    expect(renderToString(<QuestionsNavLabel count={0} />)).toBe(
      "Питання покупців",
    );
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

  it("a row: the product's photo and name, the text, the date, the buyer's name — no e-mail", () => {
    const html = renderToString(
      <BrandQuestionItem
        question={summary({ askedBy: "Олена К.", topic: "OTHER" })}
        current={false}
        onOpen={() => {}}
      />,
    );
    expect(html).toContain('src="https://cdn.example.com/p.jpg"');
    expect(html).toContain("Светр");
    expect(html).toContain("Є M?");
    expect(html).toContain("10.12.2026");
    // The card's question has no topic: only the name.
    expect(html).toMatch(/>Олена К\.</);
    expect(html).not.toContain("@");
    expect(topicLabel("OTHER")).toBeNull();
    expect(topicLabel("SIZE")).toBe("Розмір і заміри");
  });

  it("marks an answered question «✓ Відповіли»", () => {
    const answered = renderToString(
      <BrandQuestionItem
        question={summary({ status: "ANSWERED", lastAuthor: "BRAND" })}
        current={false}
        onOpen={() => {}}
      />,
    );
    expect(answered).toContain("✓ Відповіли");
    const open = renderToString(
      <BrandQuestionItem
        question={summary()}
        current={false}
        onOpen={() => {}}
      />,
    );
    expect(open).not.toContain("Відповіли");
  });

  it("has the tabs «Без відповіді» / «Відповіли» / «Закриті»", () => {
    expect(filterOf(null)).toBe("NEW");
    expect(filterOf("CLOSED")).toBe("CLOSED");
    expect(filterOf("x")).toBe("NEW");
    const counts = { open: 2, answered: 5, closed: 1, overdue: 1 };
    expect(tabCount(counts, "NEW")).toBe(2);
    expect(tabCount(counts, "ANSWERED")).toBe(5);
    expect(tabCount(undefined, "CLOSED")).toBeNull();
  });

  it("answers with «Відповісти»; no «Показати всім» — questions are private", () => {
    const page = readFileSync(
      new URL("./BrandQuestionsPage.tsx", import.meta.url),
      "utf8",
    );
    expect(page).toContain("sendLabel={b.reply}");
    expect(page).not.toMatch(/isPublic|setQuestionPublic|publicLabel/);
    expect(page).toContain("{b.privateNote}");
  });
});
