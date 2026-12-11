// Small helpers so UI state that matters lives in the URL: back closes panels, filters survive navigation.
import { useRouter } from "@tanstack/react-router";

/** Close a URL-driven panel: go back if we pushed it, otherwise drop the param in place. */
export function useCloser() {
  const router = useRouter();
  return (fallback: () => void) => {
    if (router.history.canGoBack() && (window.history.state as { __TSR_index?: number } | null)?.__TSR_index) router.history.back();
    else fallback();
  };
}
