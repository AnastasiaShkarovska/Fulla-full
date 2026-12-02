import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/client";
import type { BuyerMe } from "../../api/types";
import { buyerProfileTexts as t } from "../../shared/messages.uk";
import examples from "../../shared/validation.examples.json";
import {
  BIRTH_DATE_MIN,
  ageFromBirthDate,
  buyerProfileSchema,
  isOptionalBirthDate,
  knownBirthDate,
  todayIso,
} from "../../shared/validation";
import { AccountView } from "./AccountPage";
import { profileBody, profileErrors } from "./profileApi";

// ADR-0027: the optional date of birth (it replaced the birth year of ADR-0024), shown on
// /account as an age.

const buyer: BuyerMe = {
  id: "b-1",
  name: "Софія",
  email: "sofia@mail.com",
  phone: null,
  birthDate: null,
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

  it("a missing or broken date of birth is «Не вказано», never «NaN років»", () => {
    // An older server answers without the field (undefined) or with the old year (a number).
    for (const birthDate of [
      undefined,
      null,
      Number.NaN,
      1990,
      "1990",
      "2001-02-30",
      "15.03.2002",
      "2999-01-01",
    ]) {
      const block = account({
        ...buyer,
        birthDate: birthDate as unknown as string | null,
      });
      expect(block, String(birthDate)).toMatch(
        /<dt>Вік<\/dt><dd class="[^"]*notSet[^"]*">Не вказано<\/dd>/,
      );
      expect(block).not.toContain("NaN");
    }
    expect(knownBirthDate(undefined)).toBeNull();
    expect(knownBirthDate("2002-03-15", "2026-12-02")).toBe("2002-03-15");
    expect(knownBirthDate("2026-12-03", "2026-12-02")).toBeNull();
  });

  it("with a date of birth: the age with the right plural form", () => {
    const year = new Date().getFullYear();
    // 1 January: this year's birthday has always come already.
    expect(account({ ...buyer, birthDate: `${year - 24}-01-01` })).toContain(
      "<dt>Вік</dt><dd>24 роки</dd>",
    );
  });
});

describe("the age from the full date of birth", () => {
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

  it("counts a year only from the birthday on", () => {
    expect(ageFromBirthDate("2002-03-15", "2026-03-14")).toBe(23);
    expect(ageFromBirthDate("2002-03-15", "2026-03-15")).toBe(24);
    expect(ageFromBirthDate("2002-03-15", "2026-12-02")).toBe(24);
    expect(ageFromBirthDate("2002-12-31", "2026-12-02")).toBe(23);
    // Born on 29 February: in other years the birthday counts from 1 March.
    expect(ageFromBirthDate("2004-02-29", "2026-02-28")).toBe(21);
    expect(ageFromBirthDate("2004-02-29", "2026-03-01")).toBe(22);
    // Born today: 0.
    expect(ageFromBirthDate("2026-12-02", "2026-12-02")).toBe(0);
  });

  it("a year moved by the migration (1 January) gives the age of that year", () => {
    expect(ageFromBirthDate("1990-01-01", "2026-12-02")).toBe(36);
  });
});

describe("«Дата народження» on /account/profile", () => {
  it("the examples shared with @BirthDate (JUnit) give the same answers", () => {
    const { today, examples: list } = examples.birthDate;
    expect(list.length).toBeGreaterThan(0);
    for (const { value, valid } of list) {
      expect(isOptionalBirthDate(value, today), JSON.stringify(value)).toBe(
        valid,
      );
    }
  });

  it("valid, in the future, before 1900, empty", () => {
    const today = "2026-12-02";
    expect(isOptionalBirthDate("2002-03-15", today)).toBe(true);
    expect(isOptionalBirthDate("2026-12-03", today)).toBe(false);
    expect(isOptionalBirthDate("1899-12-31", today)).toBe(false);
    expect(isOptionalBirthDate(BIRTH_DATE_MIN, today)).toBe(true);
    expect(isOptionalBirthDate("", today)).toBe(true);
  });

  it("todayIso is the local date as YYYY-MM-DD", () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });

  it("the form schema refuses a future date with the text, accepts an empty one", () => {
    const schema = buyerProfileSchema({ email: "sofia@mail.com", phone: null });
    const base = {
      name: "Софія",
      email: "sofia@mail.com",
      phone: "",
      currentPassword: "",
    };
    expect(schema.safeParse({ ...base, birthDate: "" }).success).toBe(true);
    expect(schema.safeParse({ ...base, birthDate: "1990-07-01" }).success).toBe(
      true,
    );
    for (const birthDate of ["2999-01-01", "1899-12-31", "2001-02-30"]) {
      const wrong = schema.safeParse({ ...base, birthDate });
      expect(wrong.success).toBe(false);
      expect(wrong.error?.issues[0]?.path).toEqual(["birthDate"]);
      expect(wrong.error?.issues[0]?.message).toBe(t.birthDateInvalid);
    }
  });

  it("PATCH body: the date as YYYY-MM-DD, an empty field as null (cleared)", () => {
    const form = {
      name: "Софія",
      email: "sofia@mail.com",
      phone: "",
      currentPassword: "",
    };
    expect(profileBody({ ...form, birthDate: "2002-03-15" }).birthDate).toBe(
      "2002-03-15",
    );
    expect(profileBody({ ...form, birthDate: "  " }).birthDate).toBeNull();
    expect(profileBody({ ...form, birthDate: "" })).toEqual({
      name: "Софія",
      email: "sofia@mail.com",
      phone: null,
      birthDate: null,
      currentPassword: null,
    });
  });

  it("a 400 on fields.birthDate shows the rule under the field", () => {
    const error = new ApiError(400, "VALIDATION_FAILED", {
      birthDate: "VALIDATION_FAILED",
    });
    expect(profileErrors(error).fields.birthDate).toBe(t.birthDateInvalid);
  });
});
