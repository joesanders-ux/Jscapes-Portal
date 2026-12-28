"use client";
import { useEffect, useState } from "react";

/**
 * A page left open while the portal is updated can misbehave (a button that does nothing, a pop-up that will not save).
 * Reloading fixes it, so this asks which version is running when the tab comes back into view and every few minutes, and
 * tells the person to reload once it has changed.
 */
export function UpdateNotice({ buildId }: { buildId: string }) {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    // The error page reads this to tell "the portal was updated" apart from a real fault.
    (window as unknown as { __portalBuild?: string }).__portalBuild = buildId;
    if (buildId === "dev") return;
    let stopped = false;
    async function check() {
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        if (!r.ok) return;
        const { id } = (await r.json()) as { id?: string };
        if (!stopped && id && id !== buildId) setStale(true);
      } catch {
        // Offline or a brief outage: try again next time.
      }
    }
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => void check(), 5 * 60 * 1000);
    return () => { stopped = true; document.removeEventListener("visibilitychange", onVisible); window.clearInterval(timer); };
  }, [buildId]);
  if (!stale) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-0 z-50 flex flex-wrap items-center justify-center gap-3 border-t border-line bg-white p-3 text-sm shadow-lg">
      <span><span aria-hidden="true">● </span>The portal has been updated. Reload this page to avoid problems when saving.</span>
      <button type="button" onClick={() => window.location.reload()} className="btn-primary btn-sm">Reload now</button>
    </div>
  );
}
