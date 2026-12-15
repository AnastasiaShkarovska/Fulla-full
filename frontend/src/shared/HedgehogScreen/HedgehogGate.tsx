import { Component, useEffect, useState, type ReactNode } from "react";
import { createLoadingGate, useBlockingState } from "./blockingLoad";
import { HedgehogScreen } from "./HedgehogScreen";

/**
 * The full-screen hedgehog of the page's main data (useBlockingQuery): «loading» after
 * HEDGEHOG_DELAY_MS of waiting (at least HEDGEHOG_MIN_SHOW_MS once shown), «error» while a main
 * query failed for a network or server reason; «Спробувати ще» asks again.
 */
export function HedgehogGate() {
  const { loading, error, retry } = useBlockingState();
  const [shown, setShown] = useState(false);
  const [gate] = useState(() => createLoadingGate({ onChange: setShown }));
  useEffect(() => gate.setBusy(loading), [gate, loading]);
  useEffect(() => () => gate.dispose(), [gate]);

  if (error !== null) return <HedgehogScreen kind="error" onRetry={retry} />;
  if (shown) return <HedgehogScreen kind="loading" />;
  return null;
}

/** Reloads the page: the way back after the interface itself fell over. */
export function reloadPage() {
  window.location.reload();
}

interface BoundaryState {
  error: unknown;
}

/**
 * The boundary at the root of the app (App.tsx) and of every route (RouteError): a crash while
 * rendering shows the hedgehog's error screen; «Спробувати ще» reloads the page.
 */
export class AppErrorBoundary extends Component<
  { children?: ReactNode; onRetry?: () => void },
  BoundaryState
> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { error: error ?? new Error("Unknown render error") };
  }

  render() {
    if (this.state.error !== null) {
      return (
        <HedgehogScreen
          kind="error"
          onRetry={this.props.onRetry ?? reloadPage}
        />
      );
    }
    return this.props.children;
  }
}
