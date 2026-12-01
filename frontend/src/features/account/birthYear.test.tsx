import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/client";
import type { BuyerMe } from "../../api/types";
import { buyerProfileTexts as t } from "../../shared/messages.uk";
import examples from "../../shared/validation.examples.json";
import {
  ageFromBirthYear,
  birthYearMin,
  knownBirthYear,
  birthYearMax,
  buyerProfileSchema,
  isOptionalBirthYear,
} from "../../shared/validation";
import { AccountView } from "./AccountPage";
import { profileBody, profileErrors } from "./profileApi";

// ADR-0024: the optional birth year, shown on /account as an age.

const buyer: BuyerMe = {
  id: "b-1",
  name: "Софія",
  email: "sofia@mail.com",
  phone: null,
  birthYear: null,
  createdAt: "2026-11-30T10:00:00Z",
};

function account(me: BuyerMe): string {
  const html = renderToString(
    <MemoryRouter>
      <AccountView
        buyer={me}
        favoritesCount={0}
        skipped={0}
        busy={false}
        error={null}
        onLogout={() => undefined}
      />
    </MemoryRouter>,
  );
  return (
    /<section[^>]*aria-labelledby="account-personal"[^>]*>[\s\S]*?<\/section>/.exec(
      html,
    )?.[0] ?? ""
  );
}

describe("«Особисті дані» on /account", () => {
  it("the phone and the age are always shown; empty ones say a muted «Не вказано»", () => {
    const block = account(buyer);
    expect(block).toMatch(
      /<dt>Телефон<\/dt><dd class="[^"]*notSet[^"]*">Не вказано<\/dd>/,
    );
    expect(block).toMatch(
      /<dt>Вік<\/dt><dd class="[^"]*notSet[^"]*">Не вказано<\/dd>/,
    );
    // In order: name, email, phone, age.
    const order = ["Імʼя", "Email", "Телефон", "Вік"].map((label) =>
      block.indexOf(`<dt>${label}</dt>`),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("an empty email also says «Не вказано» (a phone account)", () => {
    const block = account({ ...buyer, email: null, phone: "+380671234567" });
    expect(block).toMatch(/<dt>Email<\/dt><dd class="[^"]*notSet/);
    expect(block).toContain("<dd>+380671234567</dd>");
  });

  it("a missing or broken birth year is «Не вказано», never «NaN років»", () => {
    // An older server answers without the field: undefined at run time.
    for (const birthYear of [undefined, null, Number.NaN, "1990", 1990.5]) {
      const block = account({
        ...buyer,
        birthYear: birthYear as unknown as number | null,
      });
      expect(block).toMatch(
        /<dt>Вік<\/dt><dd class="[^"]*notSet[^"]*">Не вказано<\/dd>/,
      );
      expect(block).not.toContain("NaN");
    }
    expect(knownBirthYear(undefined)).toBeNull();
    expect(knownBirthYear(2002, 2026)).toBe(2002);
    expect(knownBirthYear(2030, 2026)).toBeNull();
  });

  it("with a birth year: the age with the right plural form", () => {
    const year = new Date().getFullYear();
    expect(account({ ...buyer, birthYear: year - 24 })).toContain(
      "<dt>Вік</dt><dd>24 роки</dd>",
    );
  });
});

describe("the age from the birth year", () => {
  it.each([
    [1, "1 рік"],
    [2, "2 роки"],
    [5, "5 років"],
    [11, "11 років"],
    [14, "14 років"],
    [21, "21 рік"],
    [22, "22 роки"],
    [24, "24 роки"],
    [25, "25 років"],
    [101, "101 рік"],
    [111, "111 років"],
  ])("%i → «%s»", (years, text) => {
    expect(t.age(years)).toBe(text);
  });

  it("is the current year minus the birth year", () => {
    expect(ageFromBirthYear(2002, 2026)).toBe(24);
    expect(t.age(ageFromBirthYear(2005, 2026))).toBe("21 рік");
  });
});

describe("«Рік народження» on /account/profile", () => {
  it("the examples shared with @BirthYear (JUnit) give the same answers", () => {
    const { currentYear, examples: list } = examples.birthYear;
    expect(list.length).toBeGreaterThan(0);
    for (const { value, valid } of list) {
      expect(
        isOptionalBirthYear(value, currentYear),
        JSON.stringify(value),
      ).toBe(valid);
    }
  });

  it("the range is current year − 100 … current year − 14", () => {
    expect(birthYearMin(2026)).toBe(1926);
    expect(birthYearMax(2026)).toBe(2012);
  });

  it("the form schema refuses a year out of range with the text, accepts an empty one", () => {
    const schema = buyerProfileSchema({ email: "sofia@mail.com", phone: null });
    const base = {
      name: "Софія",
      email: "sofia@mail.com",
      phone: "",
      currentPassword: "",
    };
    expect(schema.safeParse({ ...base, birthYear: "" }).success).toBe(true);
    expect(schema.safeParse({ ...base, birthYear: "1990" }).success).toBe(true);
    const wrong = schema.safeParse({ ...base, birthYear: "1900" });
    expect(wrong.success).toBe(false);
    expect(wrong.error?.issues[0]?.path).toEqual(["birthYear"]);
    expect(wrong.error?.issues[0]?.message).toBe(
      t.birthYearInvalid(birthYearMin(), birthYearMax()),
    );
  });

  it("PATCH body: the year as a number, an empty field as null (cleared)", () => {
    const form = {
      name: "Софія",
      email: "sofia@mail.com",
      phone: "",
      currentPassword: "",
    };
    expect(profileBody({ ...form, birthYear: "2002" }).birthYear).toBe(2002);
    expect(profileBody({ ...form, birthYear: "  " }).birthYear).toBeNull();
    expect(profileBody({ ...form, birthYear: "" })).toEqual({
      name: "Софія",
      email: "sofia@mail.com",
      phone: null,
      birthYear: null,
      currentPassword: null,
    });
  });

  it("a 400 on fields.birthYear shows the range under the field", () => {
    const error = new ApiError(400, "VALIDATION_FAILED", {
      birthYear: "VALIDATION_FAILED",
    });
    expect(profileErrors(error).fields.birthYear).toBe(
      t.birthYearInvalid(birthYearMin(), birthYearMax()),
    );
  });
});
