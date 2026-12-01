import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build, type Rolldown } from "vite";
import { describe, expect, it } from "vitest";

// The fit editor of /account/hedgehog is a developer tool: a production build must not contain
// it. Builds the app in production mode (in memory, nothing written) and looks for its marker
// and its texts in every output file.
const root = fileURLToPath(new URL("../../..", import.meta.url));
const MARKER = "fit-editor";
const TEXT = "Налаштувати посадку";

describe("fit editor: dev build only", () => {
  it("the editor's source has the marker the build is checked for", () => {
    const source = readFileSync(
      new URL("./FitEditor.tsx", import.meta.url),
      "utf8",
    );
    expect(source).toContain(`"${MARKER}"`);
    expect(source).toContain(TEXT);
  });

  it("is not in the production build", { timeout: 120_000 }, async () => {
    // Vitest sets NODE_ENV=test, and Vite then builds with import.meta.env.DEV = true; `npm run
    // build` runs with NODE_ENV=production, as here.
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    let result: Awaited<ReturnType<typeof build>>;
    try {
      result = await build({
        root,
        mode: "production",
        logLevel: "silent",
        build: { write: false, minify: false },
      });
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }
    const outputs = (
      Array.isArray(result) ? result : [result]
    ) as Rolldown.RolldownOutput[];
    const files = outputs.flatMap((output) => output.output);
    expect(files.length).toBeGreaterThan(0);
    const texts = files.map((file) =>
      file.type === "chunk"
        ? file.code
        : typeof file.source === "string"
          ? file.source
          : new TextDecoder().decode(file.source),
    );
    expect(files.map((file) => file.fileName).join("\n")).not.toMatch(
      /FitEditor/,
    );
    for (const text of texts) {
      expect(text).not.toContain(MARKER);
      expect(text).not.toContain(TEXT);
    }
  });
});
