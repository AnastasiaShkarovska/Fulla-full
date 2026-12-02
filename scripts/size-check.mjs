// Dev size check (ADR-0014): compares the sizes of a few random imported cards per source with
// the brands' own product pages and prints a report. Read-only for the database; the site
// requests go through the import's polite fetcher (robots.txt, ≥ 2 s between requests, caps).
//
//   npm run size-check                      5 cards per source
//   npm run size-check -- 3                 3 cards per source (1…20)
//   npm run size-check -- 5 vsisvoi gepur   only these sources
import { runBackendTool } from "./backend-tool.mjs";

const [perSourceArg, ...sources] = process.argv.slice(2);
const perSource = Number.parseInt(perSourceArg ?? "5", 10);
if (!Number.isInteger(perSource) || perSource < 1 || perSource > 20) {
  console.error("[size-check] Кількість карток на джерело: від 1 до 20.");
  process.exit(1);
}
const args = [
  // No import run: the check only reads.
  "--fulla.import.enabled=false",
  `--fulla.size-check.per-source=${perSource}`,
];
if (sources.length > 0) args.push(`--fulla.size-check.sources=${sources.join(",")}`);
process.exit(await runBackendTool("size-check", "size-check", args));
