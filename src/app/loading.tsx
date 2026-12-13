import { LoadingScreen } from "@/components/LoadingScreen";

// Shown on its own (no menu) while a page outside the portal, such as sign in, loads.
export default function Loading() {
  return <LoadingScreen fullPage />;
}
