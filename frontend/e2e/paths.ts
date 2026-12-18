/** Where the audit's sessions are kept (git-ignored): e2e/.auth/<buyer|brand>.json. */
export const AUTH_DIR = new URL("./.auth/", import.meta.url).pathname;
