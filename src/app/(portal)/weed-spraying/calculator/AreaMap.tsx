"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { typedNumber } from "@/lib/spray-calc";
import { fmtNum } from "@/lib/spray-shared";

// The small part of Google's Maps JavaScript API that is used here. (Google's own type package is not installed.)
type LatLng = { lat(): number; lng(): number };
type Path = { push(v: LatLng): number; pop(): LatLng | undefined; getArray(): LatLng[] };
type Poly = { getPath(): Path; setPath(p: LatLng[]): void; setMap(m: null): void; setEditable(b: boolean): void };
type GMap = { getCenter?(): object | undefined; setCenter(c: object): void; setZoom(z: number): void; setTilt(t: number): void; fitBounds(b: object): void };
type GeoResult = { formatted_address: string; geometry: { location: LatLng; viewport: object } };
type Maps = {
  Map: new (el: HTMLElement, opts: object) => GMap;
  Polygon: new (opts: object) => Poly;
  Geocoder: new () => { geocode(req: object): Promise<{ results: GeoResult[] }> };
  event: { addListener(target: object, name: string, fn: (e: { latLng?: LatLng }) => void): { remove(): void }; trigger(target: object, name: string): void };
  geometry: { spherical: { computeArea(path: LatLng[]): number } };
  importLibrary(name: string): Promise<unknown>;
};
type GoogleNs = { maps: Maps };
type Win = Window & { google?: GoogleNs; gm_authFailure?: () => void; __gmapsLoading?: Promise<void> };

/** Rejects if a step takes too long, so the map never sits on "loading" for ever. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(`${what} took too long`)), ms);
    p.then((v) => { window.clearTimeout(t); resolve(v); }, (e) => { window.clearTimeout(t); reject(e); });
  });
}

function loadGoogleMaps(key: string): Promise<void> {
  const w = window as Win;
  if (w.google?.maps?.importLibrary) return Promise.resolve();
  if (w.__gmapsLoading) return w.__gmapsLoading;
  const p = new Promise<void>((resolve, reject) => {
    // A script tag left behind by an attempt that failed or stalled would block a fresh one, so remove it first.
    document.querySelectorAll('script[data-jscapes-maps]').forEach((el) => el.remove());
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async`;
    s.async = true;
    s.dataset.jscapesMaps = "1";
    s.onload = () => {
      // importLibrary can be a moment behind the load event.
      let tries = 0;
      const wait = () => {
        if ((window as Win).google?.maps?.importLibrary) resolve();
        else if (++tries > 50) reject(new Error("Google's script loaded but the map library was not available"));
        else window.setTimeout(wait, 100);
      };
      wait();
    };
    s.onerror = () => reject(new Error("load"));
    document.head.appendChild(s);
  });
  w.__gmapsLoading = withTimeout(p, 20000, "Google's script").catch((e) => {
    w.__gmapsLoading = undefined; // so that trying again really tries again
    throw e;
  });
  return w.__gmapsLoading;
}

type Shape = { id: number; mode: "add" | "leave"; poly: Poly };
type AreaRow = { id: number; mode: "add" | "leave"; m2: number; points: number };

const field = "h-11 rounded border border-line bg-white px-3 font-normal";


export type MeasuredArea = { area: number | null; address: string };

/**
 * Steps 1 and 2 of the calculators: find a property on a Google satellite map by postcode, outline the area on it, and say
 * how many square metres it is. It reports the area (and the address Google matched) to the page through `onChange`.
 * `purpose` only changes the wording.
 */
export function AreaMap({ mapsKey, onChange, purpose }: { mapsKey: string; onChange: (m: MeasuredArea) => void; purpose: "spray" | "lawn" }) {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GMap | null>(null);
  const gRef = useRef<GoogleNs | null>(null);
  const shapes = useRef<Shape[]>([]);
  const drawing = useRef<Shape | null>(null);
  const nextId = useRef(1);

  const [mapState, setMapState] = useState<"loading" | "ready" | "error" | "nokey">(mapsKey ? "loading" : "nokey");
  const [mapError, setMapError] = useState("");
  // Bumped to load the map again (automatically once if the first try fails, and by the "Load the map again" button).
  const [attempt, setAttempt] = useState(0);
  const [postcode, setPostcode] = useState("");
  const [house, setHouse] = useState("");
  const [found, setFound] = useState("");
  const [searchMsg, setSearchMsg] = useState("");
  const [searching, setSearching] = useState(false);
  const [rows, setRows] = useState<AreaRow[]>([]);
  const [drawingId, setDrawingId] = useState<number | null>(null);

  const [typedArea, setTypedArea] = useState("");

  // Load Google Maps once and show a satellite map of Worcestershire until a postcode is searched.
  useEffect(() => {
    if (!mapsKey) return;
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    setMapState("loading");
    setMapError("");
    const w = window as Win;
    w.gm_authFailure = () => {
      setMapState("error");
      setMapError("Google refused the map key. Check that the key is correct, that Maps JavaScript API and Geocoding API are switched on, and that this website is allowed in the key's restrictions.");
    };
    // Says which step failed and why, so a problem with the key or the network can be told apart.
    let step = "loading Google's script";
    (async () => {
      try {
        await loadGoogleMaps(mapsKey);
        const g = (window as Win).google!;
        step = "loading the map library";
        await withTimeout(g.maps.importLibrary("maps"), 20000, "the map library");
        step = "loading the measuring library";
        await withTimeout(g.maps.importLibrary("geometry"), 20000, "the measuring library");
        step = "loading the postcode search library";
        await withTimeout(g.maps.importLibrary("geocoding"), 20000, "the postcode search library");
        step = "drawing the map";
        if (cancelled || !mapEl.current) return;
        gRef.current = g;
        const map = new g.maps.Map(mapEl.current, {
          center: { lat: 52.19, lng: -2.22 },
          zoom: 11,
          mapTypeId: "satellite",
          streetViewControl: false,
          mapTypeControl: true,
          fullscreenControl: true,
          rotateControl: false,
          gestureHandling: "greedy",
        });
        map.setTilt(0);
        g.maps.event.addListener(map, "click", (e) => {
          const d = drawing.current;
          if (d && e.latLng) d.poly.getPath().push(e.latLng);
        });
        mapRef.current = map;
        // When the page is reached from the menu the map's box can still be zero-sized (or moving) as the map is made, which
        // leaves a blank grey map until the page is refreshed. Telling the map whenever its box changes size fixes that.
        const refit = () => { const c = map.getCenter?.(); g.maps.event.trigger(map, "resize"); if (c) map.setCenter(c); };
        if (typeof ResizeObserver !== "undefined" && mapEl.current) {
          observer = new ResizeObserver(() => refit());
          observer.observe(mapEl.current);
        }
        window.setTimeout(() => { if (!cancelled) refit(); }, 300);
        // If Google refused the key while the map was being made, keep that message instead of "ready".
        setMapState((cur) => (cur === "error" ? cur : "ready"));
      } catch (err) {
        console.error("Area calculator map failed while " + step, err);
        if (!cancelled && attempt === 0) {
          // One quiet second try: a slow or interrupted first load usually works the second time.
          window.setTimeout(() => { if (!cancelled) setAttempt(1); }, 1000);
        } else if (!cancelled) {
          const detail = err instanceof Error && err.message ? err.message : "";
          setMapState("error");
          setMapError(
            `The map could not be loaded (problem ${step}${detail && detail !== "load" ? `: ${detail}` : ""}). ` +
              (step === "loading Google's script"
                ? "Google's map script was blocked or could not be reached. Check the internet connection, and that an ad blocker or content filter is not blocking maps.googleapis.com."
                : "Check that Maps JavaScript API and Geocoding API are switched on for the key, and that the key allows https://staff.jscapesgls.com/*.")
          );
        }
      }
    })();
    return () => { cancelled = true; observer?.disconnect(); };
  }, [mapsKey, attempt]);

  function recompute() {
    const g = gRef.current;
    if (!g) return;
    setRows(
      shapes.current.map((s) => {
        const pts = s.poly.getPath().getArray();
        const m2 = pts.length >= 3 ? Math.round(g.maps.geometry.spherical.computeArea(pts) * 100) / 100 : 0;
        return { id: s.id, mode: s.mode, m2, points: pts.length };
      })
    );
  }

  function finish() {
    const d = drawing.current;
    if (!d) return;
    if (d.poly.getPath().getArray().length < 3) removeShape(d.id);
    else d.poly.setEditable(true);
    drawing.current = null;
    setDrawingId(null);
    recompute();
  }

  function start(m: "add" | "leave") {
    const g = gRef.current;
    if (!g || !mapRef.current) return;
    if (drawing.current) finish();
    const poly = new g.maps.Polygon({
      map: mapRef.current,
      strokeColor: m === "add" ? "#38BB86" : "#B3261E",
      strokeWeight: 3,
      fillColor: m === "add" ? "#38BB86" : "#B3261E",
      fillOpacity: m === "add" ? 0.3 : 0.2,
      clickable: false,
      editable: false,
    });
    poly.setPath([]);
    const shape: Shape = { id: nextId.current++, mode: m, poly };
    const path = poly.getPath();
    for (const ev of ["insert_at", "remove_at", "set_at"]) g.maps.event.addListener(path, ev, recompute);
    shapes.current.push(shape);
    drawing.current = shape;
    setDrawingId(shape.id);
    recompute();
  }

  function removeShape(id: number) {
    const s = shapes.current.find((x) => x.id === id);
    if (!s) return;
    s.poly.setMap(null);
    shapes.current = shapes.current.filter((x) => x.id !== id);
    if (drawing.current?.id === id) { drawing.current = null; setDrawingId(null); }
    recompute();
  }

  function undoPoint() {
    drawing.current?.poly.getPath().pop();
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    const g = gRef.current;
    const map = mapRef.current;
    const pc = postcode.trim();
    if (!g || !map) return;
    if (!/^[A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2}$/.test(pc)) { setSearchMsg("Enter a full UK postcode, for example WR1 2AB."); return; }
    setSearching(true);
    setSearchMsg("");
    try {
      const { results } = await new g.maps.Geocoder().geocode({
        address: `${house.trim()} ${pc}`.trim(),
        region: "GB",
        componentRestrictions: { country: "GB" },
      });
      const r = results[0];
      if (!r) { setSearchMsg("No match found for that postcode."); return; }
      setFound(r.formatted_address);
      map.fitBounds(r.geometry.viewport);
      map.setCenter(r.geometry.location);
      // A postcode covers several properties, so go in close; staff then find the right garden.
      map.setZoom(20);
      map.setTilt(0);
    } catch {
      setSearchMsg("The postcode search failed. Check that Geocoding API is switched on for the key, then try again.");
    } finally {
      setSearching(false);
    }
  }

  const mapNet = useMemo(() => {
    const add = rows.filter((r) => r.mode === "add").reduce((a, r) => a + r.m2, 0);
    const leave = rows.filter((r) => r.mode === "leave").reduce((a, r) => a + r.m2, 0);
    return Math.max(0, Math.round((add - leave) * 100) / 100);
  }, [rows]);

  const typed = typedArea.trim() === "" ? null : typedNumber(typedArea);
  const typedBad = typedArea.trim() !== "" && typed === null;
  const area = typed ?? (mapNet > 0 ? mapNet : null);

  // Tell the page whenever the area or the matched address changes.
  useEffect(() => { onChange({ area, address: found }); }, [area, found]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="map-h" className="flex flex-col gap-3 rounded-xl border border-line bg-surface-raised p-4">
        <h2 id="map-h" className="text-lg font-semibold">1. Find the property and outline the area</h2>
        {mapState === "nokey" && (
          <p role="status" className="rounded border border-warn bg-white p-3 text-sm">
            The satellite map is not switched on yet: no Google Maps key has been added to the portal. You can still type the area in step 2 and use the sums below.
          </p>
        )}
        {mapState === "error" && (
          <div role="alert" className="flex flex-col items-start gap-2 rounded border border-danger bg-white p-3 text-sm text-danger">
            <p>{mapError}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="btn-sm text-ink">Load the map again</button>
          </div>
        )}

        {mapState !== "nokey" && (
          <>
            <form onSubmit={search} className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm font-medium">Postcode
                <input value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="postal-code" placeholder="WR1 2AB" className={`${field} w-40 uppercase`} />
              </label>
              <label className="flex min-w-48 flex-col gap-1 text-sm font-medium">House number or name (optional)
                <input value={house} onChange={(e) => setHouse(e.target.value)} className={field} />
              </label>
              <button disabled={mapState !== "ready" || searching} className="btn-primary h-11">{searching ? "Searching..." : "Show on map"}</button>
            </form>
            {searchMsg && <p role="alert" className="text-sm text-danger">{searchMsg}</p>}
            {found && <p className="text-sm">Showing: <span className="font-semibold">{found}</span>. A postcode covers several properties, so check the map is on the right garden.</p>}

            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={mapState !== "ready"} onClick={() => start("add")} className="btn-primary">{purpose === "lawn" ? "Outline the lawn" : "Outline an area to spray"}</button>
              <button type="button" disabled={mapState !== "ready"} onClick={() => start("leave")} className="btn-outline">Outline an area to leave out</button>
              {drawingId !== null && (
                <>
                  <button type="button" onClick={undoPoint} className="btn-outline">Undo last point</button>
                  <button type="button" onClick={finish} className="btn-primary">Finish outline</button>
                </>
              )}
            </div>
            <p className="text-sm text-ink-muted" aria-live="polite">
              {drawingId !== null
                ? "Tap or click each corner of the area on the map, in order around the edge, then press Finish outline. After finishing, drag a corner to adjust it."
                : `Press ${purpose === "lawn" ? "Outline the lawn" : "Outline an area to spray"}, then tap each corner of the ${purpose === "lawn" ? "lawn" : "garden or area"} on the satellite picture. Use Outline an area to leave out for a house, pond or bed that is ${purpose === "lawn" ? "not lawn" : "not being sprayed"}.`}
            </p>

            <div ref={mapEl} role="application" aria-label="Satellite map for measuring the area" className="h-[60vh] min-h-[340px] w-full overflow-hidden rounded-lg border border-line bg-surface" />

            {rows.length > 0 && (
              <ul className="flex flex-col gap-2">
                {rows.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-white px-3 py-2 text-sm">
                    <span>
                      <span className="font-semibold">{r.mode === "add" ? (purpose === "lawn" ? "+ Lawn" : "+ To spray") : "− Leave out"}</span>:{" "}
                      {r.points < 3 ? `${r.points} ${r.points === 1 ? "corner" : "corners"} so far` : `${fmtNum(r.m2)} m²`}
                      {r.id === drawingId && " (outlining now)"}
                    </span>
                    <button type="button" onClick={() => removeShape(r.id)} className="btn-sm">Remove<span className="sr-only"> this outline</span></button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-ink-muted">Measured from Google satellite pictures, which can be out of date or slightly out of line. Treat the area as an estimate and check it on site.</p>
          </>
        )}
      </section>

      <section aria-labelledby="area-h" className="flex flex-col gap-3 rounded-xl border border-line bg-surface-raised p-4">
        <h2 id="area-h" className="text-lg font-semibold">2. {purpose === "lawn" ? "Lawn area" : "Area to spray"}</h2>
        <p className="text-2xl font-semibold" aria-live="polite">
          {area ? `${fmtNum(area)} m²` : "No area yet"}
          {area && <span className="ml-2 text-base font-normal text-ink-muted">{purpose === "spray" ? `(${fmtNum(area / 10_000)} hectares)` : ""}{typed ? ", typed in" : ", from the map"}</span>}
        </p>
        <label className="flex max-w-xs flex-col gap-1 text-sm font-medium">Or type the area in square metres (replaces the map measurement)
          <input value={typedArea} onChange={(e) => setTypedArea(e.target.value)} inputMode="decimal" className={field} />
        </label>
        {typedBad && <p role="alert" className="text-sm text-danger">Enter the area as a number above 0, for example 120 or 85.5.</p>}
      </section>
    </div>
  );
}
