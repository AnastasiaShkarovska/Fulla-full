import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { QuestionSummary } from "../../api/types";
import { MyQuestionsView } from "./MyQuestionsPage";

function summary(over: Partial<QuestionSummary> = {}): QuestionSummary {
  return {
    id: "t1",
    product: {
      id: "p1",
      name: "Светр оверсайз",
      photoUrl: "https://cdn.example.com/p.jpg",
      priceUah: 2400,
      brandName: "Lileya",
    },
    topic: "SIZE",
    status: "ANSWERED",
    askedBy: "Олена К.",
    lastMessage: "Обхват грудей 104 см",
    lastAuthor: "BRAND",
    unread: false,
    overdue: false,
    messagesCount: 2,
    createdAt: "2026-12-10T10:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
    ...over,
  };
}

const render = (questions: QuestionSummary[]) =>
  renderToString(
    <MemoryRouter>
      <MyQuestionsView questions={questions} />
    </MemoryRouter>,
  ).replaceAll("<!-- -->", "");

describe("«Мої питання»", () => {
  it("lists the threads with the product and the brand's answer", () => {
    const html = render([summary()]);
    expect(html).toContain('href="/questions/t1"');
    expect(html).toContain("Светр оверсайз");
    expect(html).toContain("Lileya · Розмір і заміри");
    expect(html).toContain("Відповідь бренду: ");
    expect(html).toContain("Обхват грудей 104 см");
    expect(html).toContain("Є відповідь");
  });

  it("a question without an answer: «Чекаємо на відповідь бренду»; no topic for the card's question", () => {
    const html = render([
      summary({
        status: "OPEN",
        topic: "OTHER",
        lastAuthor: "BUYER",
        lastMessage: "Який склад?",
      }),
    ]);
    expect(html).toContain("Чекаємо на відповідь бренду");
    expect(html).toContain("Який склад?");
    expect(html).not.toContain("Відповідь бренду:");
    expect(html).not.toContain("Інше");
  });

  it("marks a new brand answer", () => {
    const html = render([summary({ unread: true })]);
    expect(html).toContain("Нова відповідь");
    expect(html).toContain('data-unread="true"');
  });

  it("says how to ask when there are no questions", () => {
    const html = render([]);
    expect(html).toContain("Питань ще немає");
    expect(html).toContain('href="/"');
  });
});
