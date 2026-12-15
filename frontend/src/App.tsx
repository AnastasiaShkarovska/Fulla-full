import { createBrowserRouter, RouterProvider } from "react-router";
import { routes } from "./routes";
import {
  AppErrorBoundary,
  HedgehogGate,
} from "./shared/HedgehogScreen/HedgehogGate";

const router = createBrowserRouter(routes);

/**
 * The router under the root boundary (a crash anywhere: the hedgehog's error screen) and the
 * hedgehog's screen of a long or failed load of a page's main data (HedgehogGate).
 */
export function App() {
  return (
    <AppErrorBoundary>
      <RouterProvider router={router} />
      <HedgehogGate />
    </AppErrorBoundary>
  );
}
