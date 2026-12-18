import { describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ApiError } from "../../api/client";
import type {
  FeedCard,
  ProductQaPage,
  QuestionMessage,
  QuestionThread,
} from "../../api/types";
import { questionTexts as t } from "../messages";
import { OpenProductCard } from "../ProductCard/ProductCard";
import {
  AskBrandButton,
  AskBrandButtonView,
  LoginToAskView,
  QuestionFormView,
  type QuestionFormViewProps,
} from "./AskBrand";
import { CardQa, CardQaView } from "./CardQa";
import { ChatThreadView, type ChatThreadViewProps } from "./ChatThread";
import {
  EMPTY_QUESTION,
  QA_SHOWN,
  askedByLabel,
  badgeLabel,
  canSend,
  qaVisibleCount,
  questionServerErrors,
  validateQuestion,
} from "./questionLogic";
import { productQaKey } from "./questionsApi";

const CARD: FeedCard = {
  id: "p1",
  name: "Светр оверсайз",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://cdn.example.com/p.jpg",
  productUrl: "https://shop.example.com/p",
};

const SCRIPT = "<script>alert('x')</script>";

function inApp(node: ReactNode, client = new QueryClient()) {
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function qa(count: number): ProductQaPage {
  return {
    count,
    items: Array.from({ length: count }, (_, i) => ({
      id: `q${i}`,
      topic: "SIZE" as const,
      question: `Питання ${i}`,
      askedBy: i === 0 ? null : "Олена К.",
      askedAt: "2026-12-10T10:00:00Z",
      answer: `Відповідь ${i}`,
      answeredAt: "2026-12-10T12:00:00Z",
    })),
  };
}

function message(over: Partial<QuestionMessage> = {}): QuestionMessage {
  return {
    id: "m1",
    author: "BUYER",
    text: "Який заміт грудей?",
    hidden: false,
    mine: true,
    reportedByMe: false,
    createdAt: "2026-12-10T10:00:00Z",
    ...over,
  };
}

function thread(over: Partial<QuestionThread> = {}): QuestionThread {
  return {
    id: "t1",
    product: {
      id: "p1",
      name: "Светр оверсайз",
      photoUrl: null,
      priceUah: 2400,
      brandName: "Lileya",
    },
    topic: "SIZE",
    status: "ANSWERED",
    isPublic: false,
    askedBy: "Олена К.",
    overdue: false,
    canReply: true,
    messages: [
      message(),
      message({ id: "m2", author: "BRAND", text: "104 см", mine: false }),
    ],
    createdAt: "2026-12-10T10:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
    ...over,
  };
}

function chat(over: Partial<ChatThreadViewProps> = {}) {
  return renderToString(
    <ChatThreadView
      thread={thread()}
      reader="BUYER"
      draft=""
      sending={false}
      error={null}
      reported={new Set()}
      confirmReport={null}
      placeholder={t.write}
      closedNote={t.closedNote}
      onDraft={() => {}}
      onSend={() => {}}
      onReport={() => {}}
      {...over}
    />,
  ).replaceAll("<!-- -->", "");
}

function form(over: Partial<QuestionFormViewProps> = {}) {
  return renderToString(
    <MemoryRouter>
      <QuestionFormView
        titleId="q"
        product={CARD}
        values={EMPTY_QUESTION}
        errors={{}}
        formError={null}
        busy={false}
        sent={false}
        onChange={() => {}}
        onSubmit={() => {}}
        onClose={() => {}}
        {...over}
      />
    </MemoryRouter>,
  );
}

describe("the rules of a question", () => {
  it("needs a topic and 1–1000 characters", () => {
    expect(validateQuestion(EMPTY_QUESTION)).toEqual({
      topic: t.topicRequired,
      text: t.textRequired,
    });
    expect(validateQuestion({ topic: "SIZE", text: "   " }).text).toBe(
      t.textRequired,
    );
    expect(
      validateQuestion({ topic: "SIZE", text: "a".repeat(1001) }).text,
    ).toBe(t.textRequired);
    expect(validateQuestion({ topic: "SIZE", text: "a".repeat(1000) })).toEqual(
      {},
    );
    expect(canSend(" ")).toBe(false);
    expect(canSend("Так")).toBe(true);
  });

  it("shows the server's 429 and validation errors", () => {
    expect(
      questionServerErrors(new ApiError(429, "TOO_MANY_REQUESTS")).form,
    ).toBe(t.tooMany);
    expect(
      questionServerErrors(
        new ApiError(400, "VALIDATION_FAILED", { text: "VALIDATION_FAILED" }),
      ).fields.text,
    ).toBe(t.textRequired);
  });

  it("names the buyer «Олена К.» or «Покупець»", () => {
    expect(askedByLabel("Олена К.")).toBe("Олена К.");
    expect(askedByLabel(null)).toBe("Покупець");
    expect(askedByLabel(undefined)).toBe("Покупець");
    expect(badgeLabel(3)).toBe("3");
    expect(badgeLabel(120)).toBe("99+");
  });
});

describe("«Запитати бренд» on the open card", () => {
  it("is an outlined button with the message icon that never flips the card", () => {
    const html = renderToString(<AskBrandButtonView onClick={() => {}} />);
    expect(html).toContain("Запитати бренд");
    expect(html).toContain("<svg");
    expect(html).toContain('data-no-flip=""');
  });

  it("is on the back of the open card under «Додати в кошик», with the public Q&A", () => {
    expect(renderToString(<AskBrandButton card={CARD} />)).toBe("");
    expect(renderToString(<CardQa productId="p1" />)).toBe("");
    const client = new QueryClient();
    client.setQueryData(productQaKey(CARD.id), qa(1));
    const html = inApp(<OpenProductCard card={CARD} />, client);
    expect(html).toContain("Запитати бренд");
    expect(html).toContain("Питання і відповіді · 1");
    // Under the bar of «Додати в кошик» / «Перейти на сайт бренду».
    expect(html.indexOf("Запитати бренд")).toBeGreaterThan(
      html.indexOf("Питання і відповіді"),
    );
  });

  it("asks a guest to log in, coming back to the same page", () => {
    const html = renderToString(
      <MemoryRouter>
        <LoginToAskView
          titleId="l"
          loginTo="/login?next=%2Ffeed"
          registerTo="/register?next=%2Ffeed"
          onClose={() => {}}
        />
      </MemoryRouter>,
    );
    expect(html).toContain("Увійдіть, щоб запитати");
    expect(html).toContain('href="/login?next=%2Ffeed"');
    expect(html).toContain('href="/register?next=%2Ffeed"');
  });
});

describe("the question dialog", () => {
  it("has the mini card, the topic chips, the text, the hint and «Надіслати»", () => {
    const html = form({ values: { topic: "MATERIAL", text: "Склад?" } });
    expect(html).toContain("Светр оверсайз");
    expect(html).toContain("Lileya");
    for (const label of Object.values(t.topics)) expect(html).toContain(label);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Склад і догляд</);
    expect(html).toContain("Відповідь прийде в «Мої питання»");
    expect(html).toContain("6/1000");
    expect(html).toContain(">Надіслати<");
  });

  it("shows the errors and, once sent, the way to «Мої питання»", () => {
    const errors = form({ errors: { topic: t.topicRequired } });
    expect(errors).toContain(t.topicRequired);
    const sent = form({ sent: true });
    expect(sent).toContain("Питання надіслано");
    expect(sent).toContain('href="/questions"');
    expect(sent).not.toContain("<textarea");
  });

  it("never flips or swipes the card behind it", () => {
    expect(form()).toContain('data-no-swipe=""');
  });
});

describe("«Питання і відповіді · N»", () => {
  it("is folded, «Показати ще» opens more", () => {
    const view = (expanded: number) =>
      renderToString(
        <CardQaView
          page={qa(6)}
          expanded={expanded}
          onMore={() => {}}
          onLess={() => {}}
        />,
      );
    const folded = view(0);
    expect(folded).toContain("Питання і відповіді · 6");
    expect(folded).toContain("Питання 1");
    expect(folded).not.toContain(`Питання ${QA_SHOWN}`);
    expect(folded).toContain("Показати ще");
    expect(view(2)).toContain("Питання 5");
    expect(view(2)).toContain("Згорнути");
    expect(qaVisibleCount(6, 0)).toBe(QA_SHOWN);
    expect(qaVisibleCount(6, 5)).toBe(6);
  });

  it("names the buyer only «Олена К.» or «Покупець» and shows the brand's answer", () => {
    const html = renderToString(
      <CardQaView
        page={qa(2)}
        expanded={0}
        onMore={() => {}}
        onLess={() => {}}
      />,
    );
    expect(html).toContain("Покупець");
    expect(html).toContain("Олена К.");
    expect(html).toContain("Відповідь бренду");
  });

  it("says when there are none", () => {
    expect(
      renderToString(
        <CardQaView
          page={qa(0)}
          expanded={0}
          onMore={() => {}}
          onLess={() => {}}
        />,
      ),
    ).toContain(t.qaEmpty);
  });

  it("renders text as text, never as HTML", () => {
    const page = qa(1);
    page.items[0] = {
      ...page.items[0]!,
      question: SCRIPT,
      answer: "<b>так</b>",
    };
    const html = renderToString(
      <CardQaView
        page={page}
        expanded={0}
        onMore={() => {}}
        onLess={() => {}}
      />,
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("the thread as a chat", () => {
  it("puts mine on the right (light green) and the brand's on the left", () => {
    const html = chat();
    expect(html).toMatch(/data-mine="true"[^>]*>.*Який заміт грудей\?/s);
    expect(html).toMatch(/data-mine="false"[^>]*>.*104 см/s);
    expect(html).toContain("Ви ·");
    expect(html).toContain("Lileya ·");
    expect(html).toContain('placeholder="Написати…"');
  });

  it("offers «Поскаржитися» only on the other side's messages", () => {
    const html = chat();
    expect(html.match(/Поскаржитися/g)).toHaveLength(1);
    expect(chat({ confirmReport: "m2" })).toContain("Надіслати скаргу?");
    expect(chat({ reported: new Set(["m2"]) })).toContain("Скаргу надіслано");
  });

  it("shows a hidden message as hidden, and no input in a closed thread", () => {
    const html = chat({
      thread: thread({
        status: "CLOSED",
        canReply: false,
        messages: [
          message(),
          message({
            id: "m2",
            author: "BRAND",
            text: null,
            hidden: true,
            mine: false,
          }),
        ],
      }),
    });
    expect(html).toContain("Повідомлення приховано модератором");
    expect(html).not.toContain("<textarea");
    expect(html).toContain(t.closedNote);
  });

  it("never renders HTML from a message", () => {
    const html = chat({
      thread: thread({ messages: [message({ text: SCRIPT })] }),
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
