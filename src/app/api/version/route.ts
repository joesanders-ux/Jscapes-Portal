import { BUILD_ID } from "@/lib/build-id";

export const dynamic = "force-dynamic";

// Lets an open page ask which version is running now, to spot that the portal was updated while the page was left open.
export function GET() {
  return Response.json({ id: BUILD_ID }, { headers: { "Cache-Control": "no-store" } });
}
