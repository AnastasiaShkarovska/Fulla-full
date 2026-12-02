// Runs a one-off dev tool of the backend (a Spring profile that does its job and exits), e.g.
// the size check or the import commands. With `npm run dev` running, the tool connects to that
// embedded Postgres (port 15432) instead of starting a second one on the same data directory.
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

/**
 * @param {string} name     prefix of the messages, e.g. "size-check"
 * @param {string} profile  the tool's Spring profile (added to dev)
 * @param {string[]} toolArgs Spring arguments of the tool
 */
export async function runBackendTool(name, profile, toolArgs) {
  const attach = await isListening(DEV_DB_PORT);
  const appArgs = [
    // The web layer is part of the app (security config); a free random port, never 8080.
    "--server.port=0",
    "--spring.main.banner-mode=off",
    "--logging.level.root=WARN",
    // No brand sync from this process.
    "--fulla.brand-import.auto-refresh=false",
    ...toolArgs,
  ];
  if (attach) {
    // The local embedded Postgres of `npm run dev` (user postgres, no password, local only).
    appArgs.push(
      "--fulla.dev-db.attach=true",
      `--spring.datasource.url=jdbc:postgresql://localhost:${DEV_DB_PORT}/postgres`,
      "--spring.datasource.username=postgres",
    );
    console.log(`[${name}] npm run dev уже працює: використовую його базу.`);
  }
  const result = spawnSync(
    mvnw,
    [
      "-q",
      "spring-boot:run",
      `-Dspring-boot.run.profiles=dev,${profile}`,
      // Quoted for the shell on Windows (`shell: true` joins the command line as text).
      `-Dspring-boot.run.arguments=${isWindows ? `"${appArgs.join(" ")}"` : appArgs.join(" ")}`,
    ],
    { cwd: backendDir, stdio: "inherit", shell: isWindows },
  );
  return result.status ?? 1;
}
