import type { QueryClient } from "@tanstack/react-query";
import { HeadContent, Link, Outlet, createRootRouteWithContext, useRouter, type ErrorComponentProps } from "@tanstack/react-router";

import { Logo } from "@/components/paper";
import { Toaster } from "@/components/ui/sonner";
import { DataProvider } from "@/lib/data-source";
import { DeliveryProvider } from "@/lib/delivery";

function NotFound() {
  return (
    <div className="tex-cream grid min-h-screen place-items-center px-4">
      <div className="paper-card max-w-md p-8 text-center">
        <Logo className="mx-auto size-12" />
        <p className="hand mt-4 text-2xl text-primary">This page isn't in the ledger</p>
        <h1 className="mt-1 font-display text-4xl font-semibold">404</h1>
        <p className="mt-2 text-sm text-muted-foreground">The page you opened doesn't exist or has moved.</p>
        <Link to="/" className="mt-6 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">Back to the cover</Link>
      </div>
    </div>
  );
}

function RootError({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  return (
    <div className="tex-cream grid min-h-screen place-items-center px-4" role="alert">
      <div className="paper-card max-w-md p-8 text-center">
        <p className="hand text-2xl text-primary">Something smudged the page</p>
        <h1 className="mt-1 font-display text-2xl font-semibold">This screen didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">Try again. If the backend is offline, the app keeps working on demo data.</p>
        <button type="button" onClick={() => { void router.invalidate(); reset(); }} className="mt-6 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">Try again</button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({ meta: [{ title: "Karobar Copilot" }] }),
  component: () => (
    <DataProvider>
      <HeadContent />
      <DeliveryProvider>
        <Outlet />
      </DeliveryProvider>
      <div className="grain-overlay" aria-hidden="true" />
      <Toaster position="bottom-right" richColors={false} />
    </DataProvider>
  ),
  notFoundComponent: NotFound,
  errorComponent: RootError,
});
