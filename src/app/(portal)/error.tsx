"use client";

/**
 * Shown when something on a page fails while it is in use. The most common cause is that the portal was updated while a
 * page was already open (the old page then sends a request the new version no longer understands), which a reload fixes.
 * Nothing the person typed is lost from the saved records: a check or report is only saved when it says it was.
 */
export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-xl flex-col gap-4 rounded-xl border border-line bg-surface-raised p-6">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm">
        This page hit a problem. The portal may have just been updated while this page was open. Reloading the page usually fixes it.
        If what you were doing does not appear in the list afterwards, it was not saved, so please do it again.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => window.location.reload()} className="btn-primary">Reload the page</button>
        <button type="button" onClick={reset} className="btn-outline">Try again</button>
      </div>
      {error.digest && <p className="text-xs text-ink-muted">Reference: {error.digest}</p>}
    </div>
  );
}
