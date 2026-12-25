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
  NAME_IDLE,
  saveHedgehogName,
  startEditing,
  submitName,
  typeDraft,
  type HedgehogNameViewProps,
  type NameEditState,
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

  it("a name: the name, a pencil button and «Змінити ім'я»; each opens the field", () => {
    const { props, tree } = view({ name: "Фунтик" });
    const markup = renderToString(tree);
    expect(markup).not.toContain("<input");
    const buttons = elements(tree).filter((e) => e.type === "button");
    expect(buttons).toHaveLength(3);
    const [nameButton, pencil, link] = buttons;
    // the name itself: clickable, not one more tab stop
    expect(nameButton?.props.children).toBe("Фунтик");
    expect(nameButton?.props.tabIndex).toBe(-1);
    // the pencil: an icon (no text), labelled, with a tooltip
    expect(pencil?.props["aria-label"]).toBe("Змінити ім'я їжачка");
    expect(pencil?.props.title).toBe("Змінити ім'я");
    expect(markup).toMatch(
      /<button[^>]*aria-label="Змінити ім&#x27;я їжачка"[^>]*><svg[^>]*width="20"[^>]*height="20"/,
    );
    expect(link?.props.children).toBe("Змінити ім'я");
    for (const button of buttons) (button.props.onClick as () => void)();
    expect(props.onEdit).toHaveBeenCalledTimes(3);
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
    // «Скасувати» next to «Зберегти» does the same as Escape
    const cancel = elements(tree).find(
      (e) => e.type === "button" && e.props.children === "Скасувати",
    );
    expect(renderToString(tree)).toMatch(
      /<button type="submit"[^>]*>Зберегти<\/button><button type="button"[^>]*>Скасувати<\/button>/,
    );
    (cancel?.props.onClick as () => void)();
    expect(props.onCancel).toHaveBeenCalledTimes(2);
    // the field takes focus with the current name selected
    expect(input?.props.autoFocus).toBe(true);
    const select = vi.fn();
    (input?.props.onFocus as (e: object) => void)({
      currentTarget: { select },
    });
    expect(select).toHaveBeenCalledOnce();
  });

  it("the first name (no name yet): no «Скасувати», the field does not grab focus", () => {
    const markup = html({});
    expect(markup).not.toContain("Скасувати");
    expect(markup).not.toContain("autofocus");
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

describe("changing the name, step by step like the page (fake backend)", () => {
  /**
   * The page's steps without a DOM: the field's state functions, onSave = PUT
   * /api/me/avatar/name (as useAvatarItems.rename), the name shown = what the server answered.
   */
  function page(initial: string | null) {
    let server: string | null = initial;
    let shown: string | null = initial;
    let state: NameEditState = NAME_IDLE;
    const fetchSpy = vi.fn((path: string, init?: RequestInit) => {
      expect(path).toBe("/api/me/avatar/name");
      expect(init?.method).toBe("PUT");
      server = (
        JSON.parse(init?.body as string) as { hedgehogName: string | null }
      ).hedgehogName;
      return Promise.resolve(
        new Response(JSON.stringify({ itemIds: [], hedgehogName: server }), {
          status: 200,
        }),
      );
    });
    vi.stubGlobal("fetch", fetchSpy);
    const onSave = async (name: string | null) => {
      shown = (await putHedgehogName(name)).hedgehogName ?? null;
    };
    const render = () =>
      renderToString(
        HedgehogNameView({
          name: shown,
          editing: state.editing,
          draft: state.draft,
          saving: false,
          failed: state.failed,
          onDraft: noop,
          onEdit: noop,
          onCancel: noop,
          onSubmit: noop,
        }),
      );
    return {
      edit: () => (state = startEditing(shown)),
      type: (value: string) => (state = typeDraft(state, value)),
      escape: () => {
        // the field's own Escape handler calls onCancel, which sets NAME_IDLE
        const tree = HedgehogNameView({
          name: shown,
          editing: state.editing,
          draft: state.draft,
          saving: false,
          failed: state.failed,
          onDraft: noop,
          onEdit: noop,
          onCancel: () => (state = NAME_IDLE),
          onSubmit: noop,
        });
        const input = elements(tree).find((e) => e.type === "input");
        (input?.props.onKeyDown as (e: object) => void)({
          key: "Escape",
          preventDefault: noop,
        });
      },
      save: async () => (state = await submitName(state, onSave)),
      state: () => state,
      server: () => server,
      render,
      fetchSpy,
    };
  }

  it("a new name is saved on the server and shown at once", async () => {
    const p = page("Фунтик");
    p.edit();
    expect(p.state().draft).toBe("Фунтик");
    expect(p.render()).toContain('value="Фунтик"');
    p.type("Колючка");
    await p.save();
    expect(p.server()).toBe("Колючка");
    expect(p.state().editing).toBe(false);
    const markup = p.render();
    expect(markup).toContain(">Колючка</button>");
    expect(markup).not.toContain("Фунтик");
    expect(markup).not.toContain("<input");
  });

  it("Escape cancels: nothing is sent, the old name stays", () => {
    const p = page("Фунтик");
    p.edit();
    p.type("Колючка");
    p.escape();
    expect(p.state()).toEqual(NAME_IDLE);
    expect(p.fetchSpy).not.toHaveBeenCalled();
    expect(p.server()).toBe("Фунтик");
    expect(p.render()).toContain(">Фунтик</button>");
  });

  it("an empty field + «Зберегти» removes the name: the placeholder field comes back", async () => {
    const p = page("Фунтик");
    p.edit();
    p.type("");
    await p.save();
    expect(p.server()).toBeNull();
    const markup = p.render();
    expect(markup).toContain('placeholder="Придумай ім&#x27;я своєму їжачку"');
    expect(markup).not.toContain("Фунтик");
    expect(markup).not.toContain("Скасувати");
  });

  it("an invalid name stays in the field with the red line and is never sent", async () => {
    const p = page("Фунтик");
    p.edit();
    p.type("Фунтик🦔");
    await p.save();
    expect(p.fetchSpy).not.toHaveBeenCalled();
    expect(p.state().editing).toBe(true);
    expect(p.render()).toContain(
      "Від 1 до 20 символів: літери, цифри, пробіл, дефіс",
    );
  });
});

describe("where the name is shown", () => {
  const wardrobe = (hedgehogName: string | null) =>
    renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={[]} hedgehogName={hedgehogName} />
      </MemoryRouter>,
    );

  it("the wardrobe title: «Гардероб» and the name in the genitive under it; only «Гардероб» without a name", () => {
    expect(wardrobe("Шопоголік")).toMatch(
      /<h1 id="wardrobe-title"[^>]*><span[^>]*>Гардероб<\/span> <span[^>]*>Шопоголіка<\/span><\/h1>/,
    );
    expect(wardrobe("Маша")).toMatch(/<span[^>]*>Маші<\/span><\/h1>/);
    // no «їжачка» any more
    expect(wardrobe("Шопоголік")).not.toMatch(/<h1[^>]*>.*їжачка.*<\/h1>/);
    expect(wardrobe(null)).toMatch(
      /<h1 id="wardrobe-title"[^>]*><span[^>]*>Гардероб<\/span><\/h1>/,
    );
  });

  it("everywhere else the name stays as typed (nominative): under the avatar and in the field", () => {
    const markup = wardrobe("Шопоголік");
    expect(markup).toContain(">Шопоголік</button>");
    expect(
      renderToString(
        HedgehogNameView({
          name: "Шопоголік",
          editing: true,
          draft: "Шопоголік",
          saving: false,
          failed: false,
          onDraft: noop,
          onEdit: noop,
          onCancel: noop,
          onSubmit: noop,
        }),
      ),
    ).toContain('value="Шопоголік"');
  });

  it("the wardrobe shows the name under the avatar, or the field without one", () => {
    expect(wardrobe("Фунтик")).toMatch(
      /<button type="button"[^>]*tabindex="-1"[^>]*>Фунтик<\/button><button[^>]*aria-label="Змінити ім&#x27;я їжачка"/,
    );
    expect(wardrobe("Фунтик")).toMatch(
      /<button[^>]*>Змінити ім&#x27;я<\/button>/,
    );
    expect(wardrobe(null)).toContain("Придумай ім&#x27;я своєму їжачку");
  });

  it("/account: the name is the small avatar's tooltip", () => {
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
            busy={false}
            error={null}
            onLogout={noop}
            hedgehogName={hedgehogName}
          />
        </MemoryRouter>,
      );
    expect(account("Фунтик")).toMatch(
      /<a(?=[^>]*href="\/account\/hedgehog")[^>]*title="Фунтик"/,
    );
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
