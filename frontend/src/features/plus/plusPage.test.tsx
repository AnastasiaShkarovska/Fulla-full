import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { FeedCard, SubscriptionStatus } from "../../api/types";
import { plusTexts as t } from "../../shared/messages";
import { PlusAccountSection } from "../account/PlusAccountBlock";
import {
  exampleCard,
  PLUS_LOGIN_PATH,
  PLUS_PRICE_UAH,
  PlusPageView,
  type PlusPageViewProps,
} from "./PlusPage";

// /plus and the FULLA+ block of /account (ADR-0030).

const page = (props: Partial<PlusPageViewProps>) =>
  renderToString(
    <MemoryRouter>
      <PlusPageView
        loading={false}
        isLoggedIn
        status={null}
        busy={false}
        subscribing={false}
        canceling={false}
        error={null}
        onSubscribe={() => {}}
        onCancel={() => {}}
        {...props}
      />
    </MemoryRouter>,
  );

const status = (
  patch: Partial<SubscriptionStatus> = {},
): SubscriptionStatus => ({
  active: true,
  demo: true,
  startedAt: "2026-12-10T10:00:00Z",
  tryOnPhotoUploadedAt: null,
  ...patch,
});

describe("/plus as a plan card", () => {
  it("a guest: «Увійти й підписатися» to the login that returns to /plus", () => {
    const html = page({ isLoggedIn: false });
    expect(html).toMatch(
      /<a[^>]*href="\/login\?next=%2Fplus"[^>]*>Увійти й підписатися<\/a>/,
    );
    expect(PLUS_LOGIN_PATH).toBe("/login?next=%2Fplus");
    expect(html).not.toMatch(/<button[^>]*>Підписатися<\/button>/);
    expect(html).not.toContain(t.activeBadge);
  });

  it("logged in without FULLA+: «Підписатися» starts the demo subscription", () => {
    const html = page({ status: status({ active: false }) });
    expect(html).toMatch(/<button[^>]*>Підписатися<\/button>/);
    expect(html).not.toContain(t.loginAndSubscribe);
    // «Скасувати підписку» only in the answer of the questions, never as a button.
    expect(html).not.toMatch(/<button[^>]*>Скасувати підписку<\/button>/);
    expect(html).not.toContain('id="plus-manage"');
  });

  it("an active subscription: «Підписка активна», «Керувати» to «Керування підпискою»", () => {
    const html = page({
      status: status(),
      photo: <p data-photo-block="">photo</p>,
    });
    expect(html).toContain(t.activeBadge);
    expect(html).toMatch(/<a[^>]*href="#plus-manage"[^>]*>Керувати<\/a>/);
    expect(html).toContain('id="plus-manage"');
    expect(html).toMatch(/<button[^>]*>Скасувати підписку<\/button>/);
    expect(html).toContain("data-photo-block");
    expect(html).not.toMatch(/>Підписатися</);
    expect(html).not.toContain(t.loginAndSubscribe);
  });

  it("the price comes from PLUS_PRICE_UAH: «99 ₴ на місяць»", () => {
    expect(PLUS_PRICE_UAH).toBe(99);
    const html = page({});
    expect(html).toContain(`>${PLUS_PRICE_UAH} ₴</span>`);
    expect(html).toContain(t.perMonth);
  });

  it("the plan lists only what works, with the real limits of «Вподобане»", () => {
    const html = page({});
    for (const feature of t.planFeatures(220, 120))
      expect(html).toContain(feature);
    expect(html).toContain("До 220 речей у Вподобаному (без підписки — 120)");
    expect(html).toContain(t.demoSmall.replace("'", "&#x27;"));
  });

  it("the questions are <details> that open, honest about the photo and the limit", () => {
    const html = page({});
    expect(html).toContain(t.faqTitle);
    expect(html.match(/<details/g)).toHaveLength(4);
    expect(html.match(/<summary/g)).toHaveLength(4);
    // Closed until opened (the browser opens a <details> on a click on its <summary>).
    expect(html).not.toMatch(/<details[^>]*open/);
    expect(html).toContain(
      "фото обробляє сервіс примірки й не показується іншим користувачам",
    );
    expect(html).toContain("менше ніж 120 речей");
  });

  it("the example: a catalogue product on cream with its caption; without one, only the caption", () => {
    const card = {
      id: "p1",
      name: "Сукня «Полтава»",
      brandName: "MINT",
      priceUah: 2400,
      photoUrl: "https://img.example/dress.jpg",
      productUrl: "https://mint.example/dress",
      category: "dresses",
    } as FeedCard;
    const html = page({ example: card });
    expect(html).toContain('src="https://img.example/dress.jpg"');
    expect(html).toContain(t.exampleCaption);
    const none = page({ example: null });
    expect(none).not.toContain("<img");
    expect(none).toContain(t.exampleCaption);
    expect(
      exampleCard([
        { ...card, id: "a", category: "accessories" },
        { ...card, id: "b", photoUrl: " " },
        { ...card, id: "c" },
      ] as FeedCard[])?.id,
    ).toBe("c");
    expect(exampleCard([])).toBeNull();
  });

  it("the old page is gone: no benefit cards, no dashed demo frame", () => {
    const html = page({});
    expect(html).not.toContain("Усе, що вже є у FULLA");
    expect(html).not.toContain("Фото лише для тебе");
    expect(html).not.toContain(t.demoNote.replace("'", "&#x27;"));
    expect(html).not.toContain(t.lead);
  });
});

describe("/account: FULLA+ and «Фото для примірки»", () => {
  const section = (s: SubscriptionStatus, preview: string | null = null) =>
    renderToString(
      <MemoryRouter>
        <PlusAccountSection
          status={s}
          preview={preview}
          consent={false}
          problem={null}
          uploading={false}
          deleting={false}
          onChoose={() => {}}
          onConsent={() => {}}
          onUpload={() => {}}
          onDiscard={() => {}}
          onDelete={() => {}}
        />
      </MemoryRouter>,
    );

  it("without FULLA+ and without a photo: only «Підписатись на FULLA+»", () => {
    const html = section(status({ active: false }));
    expect(html).toContain(t.subscribeCta);
    expect(html).toContain('href="/plus"');
    expect(html).not.toContain(t.photoTitle);
  });

  it("with FULLA+: the consent before the upload, the file types", () => {
    const html = section(status());
    expect(html).toContain(t.photoTitle);
    expect(html).toContain(
      "Фото використовується лише для примірки: ми передаємо його сервісу примірки на час створення зображення і не показуємо іншим. Ви можете видалити його будь-коли",
    );
    expect(html).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(html).toContain(t.photoChoose);
    expect(html).not.toContain(t.photoDelete);
  });

  it("a chosen file: «Завантажити» stays off until the consent is given", () => {
    const html = section(status(), "blob:preview");
    expect(html).toContain('src="blob:preview"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Завантажити<\/button>/);
  });

  it("an uploaded photo: shown from /api/me, «Замінити фото» and «Видалити фото»", () => {
    const html = section(
      status({ tryOnPhotoUploadedAt: "2026-12-10T11:00:00Z" }),
    );
    expect(html).toContain(
      'src="/api/me/try-on-photo?v=2026-12-10T11%3A00%3A00Z"',
    );
    expect(html).toContain(t.photoReplace);
    expect(html).toContain(t.photoDelete);
  });

  it("after cancelling, a stored photo can still be deleted, not replaced", () => {
    const html = section(
      status({ active: false, tryOnPhotoUploadedAt: "2026-12-10T11:00:00Z" }),
    );
    expect(html).toContain(t.photoDelete);
    expect(html).toContain(t.photoNeedsPlus);
    expect(html).not.toContain(t.photoReplace);
  });
});
