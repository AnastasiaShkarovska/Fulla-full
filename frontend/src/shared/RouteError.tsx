import { useEffect } from "react";
import { useRouteError } from "react-router";
import { HedgehogScreen } from "./HedgehogScreen/HedgehogScreen";
import { reloadPage } from "./HedgehogScreen/HedgehogGate";

/** The error text for developers: never shown to buyers or brands in a production build. */
export function errorDetails(error: unknown, isDev: boolean): string | null {
  if (!isDev) return null;
  if (error instanceof Error)
    return error.stack ?? `${error.name}: ${error.message}`;
  if (typeof error === "object" && error !== null && "status" in error) {
    const { status, statusText } = error as {
      status: unknown;
      statusText?: unknown;
    };
    return `${String(status)} ${typeof statusText === "string" ? statusText : ""}`.trim();
  }
  return String(error);
}

/**
 * errorElement of the routes (routes.tsx): a page (or the layout) that crashes while rendering
 * shows the hedgehog's full-screen error, «Ой, їжачок заплутався в нитках»; «Спробувати ще»
 * reloads the page. In development the error goes to the console as well.
 */
export function RouteError() {
  const error = useRouteError();
  useEffect(() => {
    const details = errorDetails(error, import.meta.env.DEV);
    if (details !== null) console.error(details);
  }, [error]);
  return <HedgehogScreen kind="error" onRetry={reloadPage} />;
}
