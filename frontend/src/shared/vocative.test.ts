import { describe, expect, it } from "vitest";
import { vocativeName } from "./vocative";

describe("vocativeName: the Ukrainian vocative of a first name", () => {
  it.each([
    ["Анастасія", "Анастасіє"],
    ["Олена", "Олено"],
    ["Андрій", "Андрію"],
    ["Микола", "Миколо"],
  ])("%s → %s", async (name, vocative) => {
    expect(await vocativeName(name)).toBe(vocative);
  });

  it("declines only the first word and keeps the rest", async () => {
    expect(await vocativeName("Олена К.")).toBe("Олено К.");
  });

  it.each(["John", "Maria", "Софія123", "", "  "])(
    "a name that isn't a Ukrainian word stays as it is: %j",
    async (name) => {
      expect(await vocativeName(name)).toBe(name);
    },
  );
});
