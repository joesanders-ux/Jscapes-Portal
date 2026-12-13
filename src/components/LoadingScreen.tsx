import Image from "next/image";

/**
 * The loading screen: the J-Scapes shovel in the centre, gently digging. It only appears if the page takes more than a
 * moment (so quick pages never flash it), is announced to screen readers as "Loading", and holds still for people who
 * have asked their device for less motion.
 */
export function LoadingScreen({ fullPage = false }: { fullPage?: boolean }) {
  return (
    <div role="status" aria-live="polite" className={`loading-screen flex items-center justify-center ${fullPage ? "min-h-screen" : "min-h-[60vh]"}`}>
      <Image src="/shovel.png" alt="" width={96} height={98} priority className="loading-shovel" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
