"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

/**
 * Forms that open from a button appear as a pop-up in the middle of the screen, with everything behind dimmed.
 * Built on the browser's own modal <dialog>: it keeps keyboard focus inside the pop-up, closes with Escape, and
 * returns focus to the button. The page behind cannot be scrolled while it is open.
 */

function Frame({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <div className="app-dialog-head">
        <h2 id={id} className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} className="btn-sm">Close<span className="sr-only"> {title}</span></button>
      </div>
      <div className="p-4" data-dialog-body="">{children}</div>
    </>
  );
}

/**
 * A button that opens its children (a form) as a pop-up. `defaultOpen` is for the page to say "open it now", for
 * example after a form was sent back with an error. Each time the server sends the page again, the pop-up follows
 * `defaultOpen`: open if there is something to show, closed after a successful save.
 */
export function FormDialog({ label, title, defaultOpen = false, triggerClassName = "btn-outline", children }: {
  label: ReactNode; title: string; defaultOpen?: boolean; triggerClassName?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const labelId = useId();
  // Counts how many times the page has closed this pop-up after a successful save. The form inside is keyed on it, so it
  // comes back empty the next time it is opened, rather than still showing the answers that were just submitted.
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (defaultOpen && !d.open) d.showModal();
    if (!defaultOpen && d.open) {
      d.close();
      setSaved((n) => n + 1);
    }
  });
  return (
    <>
      <button type="button" className={triggerClassName} onClick={() => ref.current?.showModal()}>{label}</button>
      <dialog
        ref={ref}
        aria-labelledby={labelId}
        className="app-dialog"
        onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      >
        <span id={labelId} className="sr-only">{title}</span>
        <Frame key={saved} title={title} onClose={() => ref.current?.close()}>{children}</Frame>
      </dialog>
    </>
  );
}

/**
 * A pop-up that the address of the page asks for (for example /equipment?panel=check). It opens as soon as it is
 * on the page, and closing it (Close, Escape or a click on the dimmed background) goes to `closeHref`.
 */
export function PanelDialog({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const labelId = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelId}
      className="app-dialog"
      onClose={() => router.push(closeHref, { scroll: false })}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
    >
      <span id={labelId} className="sr-only">{title}</span>
      <Frame title={title} onClose={() => ref.current?.close()}>{children}</Frame>
    </dialog>
  );
}
