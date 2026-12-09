import type { ReactNode } from "react";
import { redirect } from "next/navigation";

/**
 * The in-site admin screens are retired. All administrator access is handled
 * by the separately maintained Admin Portal, normally running locally on 3001.
 */
export default function LegacyAdminRedirectLayout({
  children,
}: {
  children: ReactNode;
}) {
  void children;
  const adminPortalUrl =
    process.env.NEXT_PUBLIC_ADMIN_PORTAL_URL?.trim() ||
    "http://localhost:3001/login";

  redirect(adminPortalUrl);
}
