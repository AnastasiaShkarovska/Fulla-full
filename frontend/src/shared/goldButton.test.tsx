import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SubmitButton } from "./auth/FormMessage";

// One gold button style (the brand cabinet, /forgot-password), from
// shared/goldButton.module.css. The buyer's cabinet has none: its buttons are green.
const read = (path: string) =>
  readFileSync(
    decodeURIComponent(new URL(path, import.meta.url).pathname),
    "utf8",
  );
const gold = read("./goldButton.module.css");
const auth = read("./auth/AuthForm.module.css");
const profileForms = read("../features/account/ProfileForms.tsx");

function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ""
  );
}

describe("the cabinet's gold button", () => {
  it("muted gold, black text, darker on hover, the same radius and font", () => {
    const base = rule(gold, ".gold,\n.gold:hover:not(:disabled)");
    expect(base).toMatch(/background-color:\s*var\(--color-gold\);/);
    expect(base).toMatch(/color:\s*var\(--color-on-gold\);/);
    expect(base).toMatch(/border-radius:\s*var\(--radius-md\);/);
    expect(base).toMatch(/font-weight:\s*var\(--font-weight-semibold\);/);
    // Its own hover rule after the shared one.
    expect(gold).toMatch(
      /\}\s*\n\.gold:hover:not\(:disabled\) \{[^}]*background-color:\s*var\(--color-gold-hover\);/,
    );
    expect(rule(gold, ".gold:focus-visible")).toMatch(/outline:/);
    // Still gold while the form is sending.
    expect(rule(gold, '.gold[aria-busy="true"]:disabled')).toMatch(
      /background-color:\s*var\(--color-gold\);/,
    );
  });

  it('tone="gold" is gold; the auth pages and the forms of /account keep the green button', () => {
    expect(rule(auth, ".submitGold")).toMatch(
      /composes:\s*gold from "\.\.\/goldButton\.module\.css";/,
    );
    const goldHtml = renderToString(
      <SubmitButton busy={false} label="Зберегти" busyLabel="…" tone="gold" />,
    );
    expect(goldHtml).toMatch(/class="[^"]*submitGold/);
    const greenHtml = renderToString(
      <SubmitButton busy={false} label="Увійти" busyLabel="…" />,
    );
    expect(greenHtml).not.toMatch(/submitGold/);
    expect(profileForms).not.toContain('tone="gold"');
  });
});
