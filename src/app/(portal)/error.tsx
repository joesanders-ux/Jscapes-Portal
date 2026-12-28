"use client";
import { useEffect, useState } from "react";

/**
 * Shown when something on a page fails while it is in use. The most common cause is that the portal was updated while a
 * page was already open (the old page then sends a request the new version no longer understands), which a reload fixes.
 * Nothing the person typed is lost from the saved records: a check or report is only saved when it says it was.
 * It checks which version is running now, so it can say plainly when the portal was updated, and it shows the technical
 * detail in small print so that a real fault can be tracked down.
 */
export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [updated, setUpdated] = useState<boolean | null>(null);
  useEffect(() => {
    console.error("Portal page error:", error);
    const loadedWith = (window as unknown as { __portalBuild?: string }).__portalBuild;
    if (!loadedWith || loadedWith === "dev") { setUpdated(null); return; }
    fetch("/api/version", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: { id?: string } | null) => setUpdated(v?.id ? v.id !== loadedWith : null))
      .catch(() => setUpdated(null));
  }, [error]);
  const detail = [error.name, error.message].filter(Boolean).join(": ");
  return (
    <div role="alert" className="mx-auto flex max-w-xl flex-col gap-4 rounded-xl border border-line bg-surface-raised p-6">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      {updated ? (
        <p className="text-sm">The portal was updated while this page was open, so this page is out of date. Reload the page to carry on.</p>
      ) : (
        <p className="text-sm">
          This page hit a problem. The portal may have just been updated while this page was open. Reloading the page usually fixes it.
        </p>
      )}
      <p className="text-sm">If what you were doing does not appear in the list afterwards, it was not saved, so please do it again.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => window.location.reload()} className="btn-primary">Reload the page</button>
        <button type="button" onClick={reset} className="btn-outline">Try again</button>
      </div>
      <p className="text-xs text-ink-muted">
        Details for support: {detail || "no message"}{error.digest ? `. Reference: ${error.digest}` : ""}
      </p>
    </div>
  );
}
