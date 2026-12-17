import type { useRouter } from "next/navigation";

/**
 * After saving or cancelling an edit, return to where the user came from (the
 * Recorded log, usually). An edit page opened straight from a link or bookmark
 * has nowhere in the app to go back to, so it goes to the dashboard instead.
 */
export function leaveForm(router: ReturnType<typeof useRouter>) {
  if (typeof window !== "undefined" && window.history.length > 1) router.back();
  else router.push("/");
}
