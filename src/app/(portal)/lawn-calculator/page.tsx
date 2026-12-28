import { requireAdmin } from "@/lib/auth";
import { LawnCalculator } from "./LawnCalculator";

export default async function LawnCalculatorPage() {
  await requireAdmin();
  // Read here, on the server, when the page is asked for: the key is only ever an environment variable, never in the code.
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY ?? "";
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Lawn Calculator</h1>
      <LawnCalculator mapsKey={mapsKey} />
    </div>
  );
}
