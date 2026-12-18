// Creates a FULLA administrator (ADR-0034), or sets a new password for an existing one:
//
//   FULLA_ADMIN_EMAIL=admin@example.com FULLA_ADMIN_PASSWORD='…12+ characters…' npm run admin:create
//
// The email and password are read from the environment only (never from arguments, so they stay
// out of the shell history and `ps`) and never printed. Uses the dev database (profile dev); with
// `npm run dev` running, its database.
import { runBackendTool } from "./backend-tool.mjs";

if (!process.env.FULLA_ADMIN_EMAIL || !process.env.FULLA_ADMIN_PASSWORD) {
  console.error(
    "[admin] Задайте FULLA_ADMIN_EMAIL і FULLA_ADMIN_PASSWORD у змінних середовища.",
  );
  process.exit(1);
}
process.exit(await runBackendTool("admin", "admin-command", []));
