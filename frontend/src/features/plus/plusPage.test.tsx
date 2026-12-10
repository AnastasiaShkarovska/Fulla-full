import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { SubscriptionStatus } from "../../api/types";
import { plusTexts as t } from "../../shared/messages.uk";
import { PlusAccountSection } from "../account/PlusAccountBlock";
import { PlusPageView, type PlusPageViewProps } from "./PlusPage";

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

describe("/plus", () => {
  it("the main benefit first, the demo note and «Підписатись»", () => {
    const html = page({ status: status({ active: false }) });
    expect(html).toContain("Приміряй одяг на себе");
    expect(html.indexOf("Приміряй одяг на себе")).toBeLessThan(
      html.indexOf("Фото лише для тебе"),
    );
    expect(html).toContain("Демо: оплата з&#x27;явиться згодом");
    expect(html).toMatch(/<button[^>]*>Підписатись<\/button>/);
    expect(html).not.toContain(t.cancel);
  });

  it("a guest is told to log in («Підписатись» leads to /login)", () => {
    const html = page({ isLoggedIn: false });
    expect(html).toContain(t.loginFirst);
    expect(html).toMatch(/<button[^>]*>Підписатись<\/button>/);
  });

  it("active: «Скасувати підписку» (the photo block is under the card)", () => {
    const html = page({ status: status() });
    expect(html).toContain(t.active);
    expect(html).toMatch(/<button[^>]*>Скасувати підписку<\/button>/);
    expect(html).not.toMatch(/>Підписатись</);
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
