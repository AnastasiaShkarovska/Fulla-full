// Dev import commands (ADR-0014, profile dev only):
//
//   npm run import:now                  every source runs one run now, going on where it stopped
//   npm run import:now -- gepur         only these sources (codes from application-dev.yml)
//   npm run import:reset                every source starts its walk from scratch, then one run
//   npm run import:reset -- onebyone
//   npm run import:full                 every source from scratch, runs one after another until
//                                       it has 300 cards or its whole catalogue is read (sources
//                                       side by side); a table of the cards per source at the end
//   npm run import:full -- gepur cher17
//   npm run import:continue             like full, but every source goes on from its saved cursor
//   npm run import:status               a table: cards per source, last run, the pass (no requests)
//
// The cap: at most fulla.import.max-products-per-source (300) Published cards per source
// (ADR-0014, addendum 2026-12-02); a source's own cap in max-products-per-source-overrides.
// vsisvoi takes none: its 25 fixed collections × 15 cards (addendum 2026-12-03).
// Without the cap, the whole catalogue (hours for a big one):
//
//   npm run import:full -- --fulla.import.max-products-per-source=0
//   npm run import:full -- --fulla.import.max-products-per-source=0 gepur
//
// Each run has the import's own budget (requests, time) and politeness (robots.txt, ≥ 2 s between
// requests to a host). The rest of a large catalogue comes with the next runs of `npm run dev`.
import { runBackendTool } from "./backend-tool.mjs";

const [mode, ...rest] = process.argv.slice(2);
const MODES = ["now", "reset", "full", "continue", "status"];
if (!MODES.includes(mode)) {
  console.error(
    "[import] Використання: node scripts/import.mjs now|reset|full|continue|status " +
      "[--fulla.import.<налаштування>=<значення> …] [код джерела …]",
  );
  process.exit(1);
}
// Spring settings (e.g. --fulla.import.max-products-per-source=0) go to the backend as they are;
// every other word is a source code.
const settings = rest.filter((arg) => arg.startsWith("--fulla.import."));
const sources = rest.filter((arg) => !arg.startsWith("--"));
const args = [
  "--fulla.import.enabled=true",
  // This process runs its sources itself: its own scheduler must not start a second cycle.
  "--fulla.import.initial-delay=24h",
  `--fulla.import-command.mode=${mode}`,
  ...settings,
];
if (sources.length > 0) args.push(`--fulla.import-command.sources=${sources.join(",")}`);
process.exit(await runBackendTool("import", "import-command", args));
