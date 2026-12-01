// Dev size check (ADR-0014): compares the sizes of a few random imported cards per source with
// the brands' own product pages and prints a report. Read-only for the database; the site
// requests go through the import's polite fetcher (robots.txt, ≥ 2 s between requests, caps).
//
//   npm run size-check                      5 cards per source
//   npm run size-check -- 3                 3 cards per source (1…20)
//   npm run size-check -- 5 vsisvoi gepur   only these sources
//
// With `npm run dev` running, it connects to that embedded Postgres (port 15432); otherwise it
// starts the embedded Postgres itself, like the backend does.
import { spawnSync } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDir = fileURLToPath(new URL("../backend/", import.meta.url));
const isWindows = process.platform === "win32";
const mvnw = isWindows ? `"${path.join(backendDir, "mvnw.cmd")}"` : path.join(backendDir, "mvnw");
/** DevDatabaseConfig.PORT: the embedded Postgres of profile dev. */
const DEV_DB_PORT = 15432;

function isListening(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const done = (listening) => {
      socket.destroy();
      resolve(listening);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.setTimeout(1000, () => done(false));
  });
}

const [perSourceArg, ...sources] = process.argv.slice(2);
const perSource = Number.parseInt(perSourceArg ?? "5", 10);
if (!Number.isInteger(perSource) || perSource < 1 || perSource > 20) {
  console.error("[size-check] Кількість карток на джерело: від 1 до 20.");
  process.exit(1);
}

const attach = await isListening(DEV_DB_PORT);
const appArgs = [
  // The web layer is part of the app (security config); a free random port, never 8080.
  "--server.port=0",
  "--spring.main.banner-mode=off",
  "--logging.level.root=WARN",
  // No import run, no brand sync: the check only reads.
  "--fulla.import.enabled=false",
  "--fulla.brand-import.auto-refresh=false",
  `--fulla.size-check.per-source=${perSource}`,
];
if (sources.length > 0) appArgs.push(`--fulla.size-check.sources=${sources.join(",")}`);
if (attach) {
  // The local embedded Postgres of `npm run dev` (user postgres, no password, local only).
  appArgs.push(
    "--fulla.dev-db.attach=true",
    `--spring.datasource.url=jdbc:postgresql://localhost:${DEV_DB_PORT}/postgres`,
    "--spring.datasource.username=postgres",
  );
  console.log("[size-check] npm run dev уже працює: читаю його базу.");
}

const result = spawnSync(
  mvnw,
  [
    "-q",
    "spring-boot:run",
    "-Dspring-boot.run.profiles=dev,size-check",
    // Quoted for the shell on Windows (`shell: true` joins the command line as text).
    `-Dspring-boot.run.arguments=${isWindows ? `"${appArgs.join(" ")}"` : appArgs.join(" ")}`,
  ],
  { cwd: backendDir, stdio: "inherit", shell: isWindows },
);
process.exit(result.status ?? 1);
