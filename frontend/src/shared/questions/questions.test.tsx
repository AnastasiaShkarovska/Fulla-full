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
  QuestionSummary,
  QuestionThread,
} from "../../api/types";
import { questionTexts as t } from "../messages";
import { OpenProductCard } from "../ProductCard/ProductCard";
import {
  ASK_PARAM,
  AskBrandButton,
  AskBrandButtonView,
  ChatDialogView,
  LoginToAskView,
  askReturnPath,
} from "./AskBrand";
import { ChatThreadView, type ChatThreadViewProps } from "./ChatThread";
import {
  askedByLabel,
  badgeLabel,
  canSend,
  isSendKey,
  openThreadFor,
  questionServerErrors,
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

const CHAT: ChatThreadViewProps = {
  thread: thread(),
  reader: "BUYER",
  draft: "",
  sending: false,
  error: null,
  reported: new Set(),
  confirmReport: null,
  placeholder: t.write,
  closedNote: t.closedNote,
  onDraft: () => {},
  onSend: () => {},
  onReport: () => {},
};

function chat(over: Partial<ChatThreadViewProps> = {}) {
  return renderToString(<ChatThreadView {...CHAT} {...over} />).replaceAll(
    "<!-- -->",
    "",
  );
}

describe("the rules of a question", () => {
  it("needs only 1–1000 characters (no topic)", () => {
    expect(canSend("")).toBe(false);
    expect(canSend("a".repeat(1001))).toBe(false);
    expect(canSend("a".repeat(1000))).toBe(true);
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

describe("«Написати бренду» on the open card", () => {
  it("is a neutral grey pill with the speech bubble that never flips the card", () => {
    const html = renderToString(<AskBrandButtonView onClick={() => {}} />);
    expect(html).toContain(">Написати бренду</button>");
    expect(html).toMatch(/class="[^"]*askLink/);
    expect(html).toContain("<svg");
    expect(html).toContain('data-no-flip=""');
    const css = readFileSync(
      new URL("./Questions.module.css", import.meta.url),
      "utf8",
    );
    const rule = /\n\.askLink \{([^}]*)\}/.exec(css)?.[1] ?? "";
    // a pill in the grey frame of «Фільтри», ordinary text, not green
    expect(rule).toContain("border: 1.5px solid var(--color-gray-frame);");
    expect(rule).toContain("border-radius: var(--radius-pill);");
    expect(rule).toContain("color: var(--color-text);");
    expect(rule).not.toContain("olive");
    const hover =
      /\n\.askLink:hover:not\(:disabled\) \{([^}]*)\}/.exec(css)?.[1] ?? "";
    // a light grey fill on hover
    expect(hover).toContain("background-color: var(--filters-button-hover);");
    // the frame and the text stay readable (not the global green hover, white text)
    expect(hover).toContain("border-color: var(--color-gray-frame);");
    expect(hover).toContain("color: var(--color-text);");
    expect(hover).not.toContain("olive");
  });

  it("sits under the reviews; the card has no public «Питання і відповіді» any more", () => {
    expect(renderToString(<AskBrandButton card={CARD} />)).toBe("");
    const html = inApp(
      <OpenProductCard
        card={{ ...CARD, sizes: [{ label: "M", available: true }] }}
      />,
    );
    expect(html).toContain("Написати бренду");
    expect(html).not.toContain("Питання і відповіді");
    expect(html).not.toContain("Питань ще немає");
    expect(html).not.toContain("Запитайте першими");
    // Beside the sizes: before the price and «Додати в кошик» / «Перейти на сайт бренду».
    expect(html.indexOf("Написати бренду")).toBeGreaterThan(
      html.indexOf("РОЗМІР") > -1
        ? html.indexOf("РОЗМІР")
        : html.indexOf("Розмір"),
    );
    expect(html.indexOf("Написати бренду")).toBeLessThan(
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

describe("the chat dialog on the card", () => {
  const dialog = (over: Partial<ChatThreadViewProps> = {}) =>
    renderToString(
      <ChatDialogView titleId="q" product={CARD} onClose={() => {}}>
        <ChatThreadView {...CHAT} {...over} />
      </ChatDialogView>,
    ).replaceAll("<!-- -->", "");

  it("has the title, «×», the mini card and the conversation in bubbles", () => {
    const html = dialog();
    expect(html).toContain("Чат з брендом");
    expect(html).toContain('aria-label="Закрити"');
    expect(html).toContain("Lileya · 2400 грн");
    expect(html).toMatch(/data-mine="true"[^>]*>.*Який заміт грудей\?/s);
    expect(html).toMatch(/data-mine="false"[^>]*>.*104 см/s);
    // The input is under the messages.
    expect(html.indexOf("<textarea")).toBeGreaterThan(html.indexOf("104 см"));
    expect(html).not.toContain("Напишіть бренду");
  });

  it("without a thread shows the hint and the input", () => {
    const html = dialog({ thread: null, emptyText: t.chatEmpty });
    expect(html).toContain(
      "Напишіть бренду — відповідь з&#x27;явиться тут і в «Мої питання»",
    );
    expect(html).toContain("<textarea");
    expect(html).not.toContain("data-mine");
  });

  it("never flips or swipes the card behind it", () => {
    expect(dialog()).toMatch(
      /<dialog[^>]*data-no-flip=""[^>]*data-no-swipe=""/,
    );
  });

  it("keeps Esc to itself: the product's window behind it stays open", () => {
    const source = readFileSync(
      new URL("./AskBrand.tsx", import.meta.url),
      "utf8",
    );
    const handlers = source.match(/onCancel=\{\(event\) => \{[^}]*\}/g) ?? [];
    expect(handlers).toHaveLength(2);
    for (const handler of handlers) expect(handler).toContain("stop(event);");
  });

  it("continues the newest thread about this product that is not closed", () => {
    const base: QuestionSummary = {
      id: "t",
      product: thread().product,
      topic: "OTHER",
      status: "ANSWERED",
      lastAuthor: "BUYER",
      unread: false,
      overdue: false,
      messagesCount: 2,
      createdAt: "2026-12-10T10:00:00Z",
      updatedAt: "2026-12-10T12:00:00Z",
    };
    const list: QuestionSummary[] = [
      { ...base, id: "old" },
      { ...base, id: "new", updatedAt: "2026-12-12T12:00:00Z" },
      {
        ...base,
        id: "closed",
        status: "CLOSED",
        updatedAt: "2026-12-14T12:00:00Z",
      },
      {
        ...base,
        id: "other",
        product: { ...base.product, id: "p2" },
        updatedAt: "2026-12-15T12:00:00Z",
      },
    ];
    expect(openThreadFor(list, "p1")?.id).toBe("new");
    expect(openThreadFor(list.slice(2), "p1")).toBeUndefined();
    expect(openThreadFor([], "p1")).toBeUndefined();
  });

  it("starts a thread with the first message and then writes in it, refreshing while open", () => {
    const source = readFileSync(
      new URL("./AskBrand.tsx", import.meta.url),
      "utf8",
    );
    // Only the product and the text (the server takes OTHER).
    expect(source).toMatch(
      /threadId === null\s*\? askQuestion\(\{ productId: product\.id, text \}\)\s*: writeMyQuestion\(threadId, text\)/,
    );
    expect(source).toContain("refetchInterval: CHAT_REFRESH_MS");
  });
});

describe("the chat's input", () => {
  const key = (over: object = {}) => ({
    key: "Enter",
    shiftKey: false,
    nativeEvent: { isComposing: false },
    ...over,
  });

  it("sends on Enter, not on Shift+Enter or while composing", () => {
    expect(isSendKey(key())).toBe(true);
    expect(isSendKey(key({ shiftKey: true }))).toBe(false);
    expect(isSendKey(key({ nativeEvent: { isComposing: true } }))).toBe(false);
    expect(isSendKey(key({ key: "a" }))).toBe(false);
  });

  it("disables the button for an empty text and while sending", () => {
    const disabled = /<button type="submit"[^>]*disabled/;
    expect(chat({ draft: " " })).toMatch(disabled);
    expect(chat({ draft: "Так" })).not.toMatch(disabled);
    expect(chat({ draft: "Так", sending: true })).toMatch(disabled);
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
