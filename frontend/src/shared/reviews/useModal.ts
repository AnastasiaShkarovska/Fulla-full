import { useEffect, useRef } from "react";
import { lockPageScroll, openModal } from "../modalControl";

/**
 * The reviews' dialogs are mounted only while open (in a portal on <body>): on mount the native
 * <dialog> opens as a modal (focus trap, Esc, ::backdrop), the focus goes to `focusRef` and the
 * page stops scrolling; on unmount all of it is undone and the focus goes back to the opener.
 */
export function useModal<Focus extends HTMLElement>() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const focusRef = useRef<Focus>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement ? active : null;
    const close = openModal(dialog, opener, focusRef.current);
    const unlock = lockPageScroll(document.body);
    return () => {
      unlock();
      close();
    };
  }, []);
  return { dialogRef, focusRef };
}
