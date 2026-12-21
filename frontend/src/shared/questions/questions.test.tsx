import { describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ApiError } from "../../api/client";
import { readFileSync } from "node:fs";
import type {
  FeedCard,
  QuestionMessage,
  QuestionThread,
} from "../../api/types";
import { questionTexts as t } from "../messages";
import { OpenProductCard } from "../ProductCard/ProductCard";
import {
  ASK_PARAM,
  AskBrandButton,
  AskBrandButtonView,
  LoginToAskView,
  QuestionFormView,
  askReturnPath,
  type QuestionFormViewProps,
} from "./AskBrand";
import { ChatThreadView, type ChatThreadViewProps } from "./ChatThread";
import {
  EMPTY_QUESTION,
  askedByLabel,
  badgeLabel,
  canSend,
  questionServerErrors,
  validateQuestion,
} from "./questionLogic";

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
  it("needs only 1–1000 characters (no topic)", () => {
    expect(validateQuestion(EMPTY_QUESTION)).toEqual({ text: t.textRequired });
    expect(validateQuestion({ text: "   " }).text).toBe(t.textRequired);
    expect(validateQuestion({ text: "a".repeat(1001) }).text).toBe(
      t.textRequired,
    );
    expect(validateQuestion({ text: "a".repeat(1000) })).toEqual({});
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
  it("is a secondary link with the speech bubble that never flips the card", () => {
    const html = renderToString(<AskBrandButtonView onClick={() => {}} />);
    expect(html).toContain(">Запитати бренд</button>");
    expect(html).toMatch(/class="[^"]*askLink/);
    expect(html).toContain("<svg");
    expect(html).toContain('data-no-flip=""');
    const css = readFileSync(
      new URL("./Questions.module.css", import.meta.url),
      "utf8",
    );
    const rule =
      /\.askLink,\s*\.askLink:hover:not\(:disabled\) \{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    expect(rule).toContain("background: none;");
    expect(rule).toContain("border: none;");
    // muted text, underlined only on hover, never green
    expect(rule).toContain("color: var(--color-text-muted);");
    expect(rule).toContain("text-decoration: none;");
    expect(css).not.toMatch(/\.askLink[^{]*\{[^}]*olive/);
    const hover =
      /no green[^\n]*\n\.askLink:hover:not\(:disabled\) \{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    expect(hover).toContain("text-decoration: underline;");
  });

  it("sits beside the sizes; the card has no public «Питання і відповіді» any more", () => {
    expect(renderToString(<AskBrandButton card={CARD} />)).toBe("");
    const html = inApp(
      <OpenProductCard
        card={{ ...CARD, sizes: [{ label: "M", available: true }] }}
      />,
    );
    expect(html).toContain("Запитати бренд");
    expect(html).not.toContain("Питання і відповіді");
    expect(html).not.toContain("Питань ще немає");
    expect(html).not.toContain("Запитайте першими");
    // Beside the sizes: before the price and «Додати в кошик» / «Перейти на сайт бренду».
    expect(html.indexOf("Запитати бренд")).toBeGreaterThan(
      html.indexOf("РОЗМІР") > -1
        ? html.indexOf("РОЗМІР")
        : html.indexOf("Розмір"),
    );
    expect(html.indexOf("Запитати бренд")).toBeLessThan(
      html.lastIndexOf("2400"),
    );
  });

  it("asks a guest to log in, coming back with the dialog open", () => {
    // On a page with the product window: the same page and ?ask=.
    expect(askReturnPath("/search", "?q=светр&product=p1", "p1")).toBe(
      `/search?q=%D1%81%D0%B2%D0%B5%D1%82%D1%80&product=p1&${ASK_PARAM}=p1`,
    );
    // The feed (no product window): the catalogue opens the product's window.
    expect(askReturnPath("/feed", "", "p1")).toBe("/?product=p1&ask=p1");
    const html = renderToString(
      <MemoryRouter>
        <LoginToAskView
          titleId="l"
          loginTo="/login?next=%2F%3Fproduct%3Dp1%26ask%3Dp1"
          registerTo="/register?next=%2F%3Fproduct%3Dp1%26ask%3Dp1"
          onClose={() => {}}
        />
      </MemoryRouter>,
    );
    expect(html).toContain("Увійдіть, щоб запитати");
    expect(html).toContain('href="/login?next=%2F%3Fproduct%3Dp1%26ask%3Dp1"');
  });

  it("reopens the dialog after the login (?ask=<this card>) and drops the parameter", () => {
    const source = readFileSync(
      new URL("./AskBrand.tsx", import.meta.url),
      "utf8",
    );
    expect(source).toMatch(
      /params\.get\(ASK_PARAM\) === card\.id && session\.isLoggedIn/,
    );
    expect(source).toMatch(/next\.delete\(ASK_PARAM\)/);
    // The dialog opens while rendering; the address changes in an effect.
    expect(source).toMatch(/if \(returning && !reopened\) \{/);
    expect(source).toMatch(
      /useEffect\(\(\) => \{\s*if \(!returning\) return;\s*setParams/,
    );
  });
});

describe("the question dialog", () => {
  it("has the mini card, the text with its counter, the private hint and the cherry «Надіслати»", () => {
    const html = form({ values: { text: "Склад?" } });
    expect(html).toContain("Светр оверсайз");
    expect(html).toContain("Lileya");
    expect(html).toContain("<textarea");
    expect(html).toContain(
      "Бренд відповість вам особисто — відповідь з&#x27;явиться в розділі «Мої питання»",
    );
    expect(html).toContain("6/1000");
    expect(html).toMatch(/class="[^"]*send[^"]*"[^>]*>Надіслати</);
    // No topic chips.
    expect(html).not.toContain(t.topicLabel);
    expect(html).not.toContain("aria-pressed");
  });

  it("shows the errors and, once sent, «Питання надіслано бренду» with «Мої питання»", () => {
    const errors = form({ errors: { text: t.textRequired } });
    expect(errors).toContain(t.textRequired);
    const sent = form({ sent: true });
    expect(sent).toContain("Питання надіслано бренду");
    expect(sent).toContain('href="/questions"');
    expect(sent).not.toContain("<textarea");
  });

  it("never flips or swipes the card behind it", () => {
    expect(form()).toContain('data-no-swipe=""');
  });

  it("sends only the product and the text (the server takes OTHER)", () => {
    const source = readFileSync(
      new URL("./AskBrand.tsx", import.meta.url),
      "utf8",
    );
    expect(source).toContain(
      "askQuestion({ productId: product.id, text: values.text.trim() })",
    );
  });
});

describe("no public questions", () => {
  it("the API has no public list of a product's questions", () => {
    const api = readFileSync(
      new URL("./questionsApi.ts", import.meta.url),
      "utf8",
    );
    expect(api).not.toMatch(/\/qa[`"']/);
    expect(api).not.toContain("/public");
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
