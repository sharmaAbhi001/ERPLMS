import { PortalButton } from "@/components/portal/portal-kit";
import { useSay } from "@/lib/words";

/** Shown while the app opens and the server does not answer. The person is still signed in. */
export function CantReachSchool({ onRetry }: { onRetry: () => void }) {
  const w = useSay();
  return (
    <main className="grid min-h-svh place-items-center bg-background p-6 text-center">
      <div role="status" className="max-w-sm">
        <h1 className="text-[26px] leading-8 font-bold">{w("Can't reach the school server")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{w("You have not been signed out. Check your internet. We keep trying, and this page opens by itself.")}</p>
        <PortalButton main className="mt-5" onClick={onRetry}>{w("Try now")}</PortalButton>
      </div>
    </main>
  );
}
