import { redirect } from "next/navigation";

// The root route must inspect Supabase callback query parameters before redirecting.
// Allow this route to resolve request-time data instead of prerendering it.
export const instant = false;

type RootPageProps = {
  searchParams: Promise<{
    code?: string;
    token_hash?: string;
    type?: string;
  }>;
};

const canonicalOrigin = "https://abijob.ng";

export default async function RootPage({ searchParams }: RootPageProps) {
  const params = await searchParams;

  // Some Supabase confirmation emails (especially older templates or links
  // generated using the project Site URL) land on "/?token_hash=...".
  // Do not send those users to the public landing page and discard the token.
  // Forward only recognized Supabase confirmation parameters to our handler
  // on Abijob's canonical domain.
  if (
    params.code ||
    (params.token_hash && (params.type === "signup" || params.type === "email"))
  ) {
    const confirmationUrl = new URL("/api/auth/confirm", canonicalOrigin);

    if (params.code) confirmationUrl.searchParams.set("code", params.code);
    if (params.token_hash) {
      confirmationUrl.searchParams.set("token_hash", params.token_hash);
    }
    if (params.type) confirmationUrl.searchParams.set("type", params.type);

    redirect(confirmationUrl.toString());
  }

  redirect("/landing");
}
