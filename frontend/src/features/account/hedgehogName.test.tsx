import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { BuyerMe } from "../../api/types";
import { BuyerHeaderView } from "../../shared/BuyerHeader";
import examples from "../../shared/avatar/hedgehogName.examples.json";
import {
  getAvatarItems,
  putHedgehogName,
} from "../../shared/avatar/useAvatarItems";
import {
  hedgehogNameValue,
  isValidHedgehogName,
} from "../../shared/validation";
import { AccountView } from "./AccountPage";
import {
  HedgehogNameView,
  saveHedgehogName,
  type HedgehogNameViewProps,
} from "./HedgehogNameField";
import { HedgehogWardrobeView } from "./HedgehogWardrobePage";

/**
 * The hedgehog's name on «Гардероб їжачка»: the rule (the same examples as HedgehogName.java),
 * the field and the name under the avatar, Enter / Escape, the title, /account, the header
 * avatar's tooltip and PUT /api/me/avatar/name.
 */

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const noop = () => {};

function view(props: Partial<HedgehogNameViewProps>) {
  const all: HedgehogNameViewProps = {
    name: null,
    editing: false,
    draft: "",
    saving: false,
    failed: false,
    onDraft: vi.fn(),
    onEdit: vi.fn(),
    onCancel: vi.fn(),
    onSubmit: vi.fn(),
    ...props,
  };
  return { props: all, tree: HedgehogNameView(all) };
}

const html = (props: Partial<HedgehogNameViewProps>) =>
  renderToString(view(props).tree);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the rule: the same examples as HedgehogName.java", () => {
  it.each(examples.valid)("«$input» is saved as $saved", ({ input, saved }) => {
    expect(isValidHedgehogName(input)).toBe(true);
    expect(hedgehogNameValue(input)).toBe(saved);
  });

  it.each(examples.invalid)("«%s» is refused", (input) => {
    expect(isValidHedgehogName(input)).toBe(false);
  });
});

describe("the name under the avatar", () => {
  it("no name: a field «Придумай ім'я своєму їжачку» and «Зберегти»", () => {
    const markup = html({});
    expect(markup).toContain('placeholder="Придумай ім&#x27;я своєму їжачку"');
    expect(markup).toMatch(/<button type="submit"[^>]*>Зберегти<\/button>/);
    expect(markup).not.toContain("Від 1 до 20 символів");
  });

  it("a name: shown with ✎; a click on it opens the field", () => {
    const { props, tree } = view({ name: "Фунтик" });
    const markup = renderToString(tree);
    expect(markup).toMatch(/>Фунтик<\/span><span[^>]*aria-hidden="true">✎/);
    expect(markup).not.toContain("<input");
    const button = elements(tree).find((e) => e.type === "button");
    expect(button?.props["aria-label"]).toBe("Змінити ім'я їжачка: Фунтик");
    (button?.props.onClick as () => void)();
    expect(props.onEdit).toHaveBeenCalledOnce();
  });

  it("editing: the field holds the draft; Enter saves, Escape cancels", () => {
    const { props, tree } = view({
      name: "Фунтик",
      editing: true,
      draft: "Колючка",
    });
    expect(renderToString(tree)).toContain('value="Колючка"');
    const form = elements(tree).find((e) => e.type === "form");
    const input = elements(tree).find((e) => e.type === "input");
    // Enter in a form submits it.
    const submit = { preventDefault: vi.fn() };
    (form?.props.onSubmit as (e: typeof submit) => void)(submit);
    expect(submit.preventDefault).toHaveBeenCalled();
    expect(props.onSubmit).toHaveBeenCalledOnce();
    const onKeyDown = input?.props.onKeyDown as (e: object) => void;
    onKeyDown({ key: "Enter", preventDefault: vi.fn() });
    expect(props.onCancel).not.toHaveBeenCalled();
    onKeyDown({ key: "Escape", preventDefault: vi.fn() });
    expect(props.onCancel).toHaveBeenCalledOnce();
  });

  it("an invalid name: a red line under the field and «Зберегти» is off", () => {
    const markup = html({ draft: "Фунтик🦔" });
    expect(markup).toMatch(
      /<button type="submit"[^>]*disabled=""[^>]*>Зберегти<\/button>/,
    );
    expect(markup).toMatch(
      /<p id="hedgehog-name-error"[^>]*>Від 1 до 20 символів: літери, цифри, пробіл, дефіс<\/p>/,
    );
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain('aria-describedby="hedgehog-name-error"');
  });

  it("a failed save says so", () => {
    expect(html({ draft: "Фунтик", failed: true })).toContain(
      "Не вдалося зберегти ім&#x27;я. Спробуйте ще раз.",
    );
  });
});

describe("saving", () => {
  it("sends the name trimmed; a blank field removes it", async () => {
    const onSave = vi.fn(() => Promise.resolve());
    await expect(saveHedgehogName("  Фунтик ", onSave)).resolves.toBe("saved");
    expect(onSave).toHaveBeenLastCalledWith("Фунтик");
    await expect(saveHedgehogName("   ", onSave)).resolves.toBe("saved");
    expect(onSave).toHaveBeenLastCalledWith(null);
  });

  it("an invalid name is never sent", async () => {
    const onSave = vi.fn(() => Promise.resolve());
    for (const input of examples.invalid) {
      await expect(saveHedgehogName(input, onSave)).resolves.toBe("invalid");
    }
    expect(onSave).not.toHaveBeenCalled();
  });

  it("a refused save is «failed»", async () => {
    const onSave = vi.fn(() => Promise.reject(new Error("400")));
    await expect(saveHedgehogName("Фунтик", onSave)).resolves.toBe("failed");
  });

  it("PUT /api/me/avatar/name; the name is there again after a reload", async () => {
    // A fake backend: PUT names the hedgehog, GET answers with the items and the name.
    let stored: string | null = null;
    const fetchSpy = vi.fn((path: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        expect(path).toBe("/api/me/avatar/name");
        stored = (
          JSON.parse(init.body as string) as { hedgehogName: string | null }
        ).hedgehogName;
      } else {
        expect(path).toBe("/api/me/avatar");
      }
      return Promise.resolve(
        new Response(JSON.stringify({ itemIds: [], hedgehogName: stored }), {
          status: 200,
        }),
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    await putHedgehogName("Фунтик");
    expect(fetchSpy.mock.calls[0]?.[1]?.method).toBe("PUT");
    await expect(getAvatarItems()).resolves.toEqual({
      itemIds: [],
      hedgehogName: "Фунтик",
    });
  });
});

describe("where the name is shown", () => {
  const wardrobe = (hedgehogName: string | null) =>
    renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={[]} hedgehogName={hedgehogName} />
      </MemoryRouter>,
    );

  it("the wardrobe title: «Гардероб» and «їжачка Фунтик» under it; as before without a name", () => {
    expect(wardrobe("Фунтик")).toMatch(
      /<h1 id="wardrobe-title"[^>]*><span[^>]*>Гардероб<\/span> <span[^>]*>їжачка Фунтик<\/span><\/h1>/,
    );
    expect(wardrobe(null)).toMatch(
      /<h1 id="wardrobe-title"[^>]*>Гардероб їжачка<\/h1>/,
    );
  });

  it("the wardrobe shows the name under the avatar, or the field without one", () => {
    expect(wardrobe("Фунтик")).toMatch(/>Фунтик<\/span><span[^>]*>✎/);
    expect(wardrobe(null)).toContain("Придумай ім&#x27;я своєму їжачку");
  });

  it("/account: the name under the avatar", () => {
    const buyer: BuyerMe = {
      id: "b1",
      name: "Софія",
      email: "sofia@mail.com",
      phone: null,
      birthDate: null,
      createdAt: "2026-11-30T10:00:00Z",
    };
    const account = (hedgehogName: string | null) =>
      renderToString(
        <MemoryRouter>
          <AccountView
            buyer={buyer}
            favoritesCount={0}
            skipped={0}
            busy={false}
            error={null}
            onLogout={noop}
            hedgehogName={hedgehogName}
          />
        </MemoryRouter>,
      );
    expect(account("Фунтик")).toMatch(/<p class="[^"]*">Фунтик<\/p>/);
    expect(account(null)).not.toContain("Фунтик");
  });

  it("the header avatar: the name is its tooltip («Мій кабінет» without one)", () => {
    const header = (hedgehogName: string | null) =>
      renderToString(
        <MemoryRouter>
          <BuyerHeaderView
            mode="full"
            enter={null}
            content={{
              pathname: "/",
              city: { kind: "all" },
              onCity: noop,
              language: "UA",
              onLanguage: noop,
              newFavorites: 0,
              buyerName: "Софія",
              hedgehogName,
            }}
            reveal={false}
            panelId="p"
            fullHeight={128}
            barHeight={48}
            animating={false}
            reduceMotion
            onToggle={noop}
            onLogo={noop}
          />
        </MemoryRouter>,
      );
    const avatarLink = (markup: string) =>
      /<a[^>]*href="\/account"[^>]*>/.exec(markup)?.[0] ?? "";
    const named = avatarLink(header("Фунтик"));
    expect(named).toContain('aria-label="Мій кабінет"');
    expect(named).toContain('title="Фунтик"');
    expect(avatarLink(header(null))).toContain('title="Мій кабінет"');
  });
});
