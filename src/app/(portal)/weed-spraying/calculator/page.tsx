import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { AreaCalculator } from "./AreaCalculator";

export default async function SprayCalculatorPage() {
  await requireUser();
  // Read here, on the server, when the page is asked for, so the key is only ever an environment variable and never in the code.
  // A Google Maps key is visible in the browser by design: it must be restricted to this site in Google Cloud (see the README).
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY ?? "";
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">PA6 Weed Spraying Logbook</h1>
      <nav aria-label="Weed spraying sections" className="seg self-start">
        <Link href="/weed-spraying" className="seg-item">Logbook</Link>
        <Link href="/weed-spraying/calculator" aria-current="page" className="seg-item">Area calculator</Link>
      </nav>
      <AreaCalculator mapsKey={mapsKey} />
    </div>
  );
}
