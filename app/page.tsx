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

export default async function RootPage({ searchParams }: RootPageProps) {
  const params = await searchParams;

  // Supabase confirmation links may land on the root URL. Preserve the
  // callback parameters and hand them to the same deployment's handler.
  // A relative redirect is important: never send preview links to production
  // or production links to an unrelated preview deployment.
  if (
    params.code ||
    (params.token_hash && (params.type === "signup" || params.type === "email"))
  ) {
    const confirmationParams = new URLSearchParams();

    if (params.code) confirmationParams.set("code", params.code);
    if (params.token_hash) {
      confirmationParams.set("token_hash", params.token_hash);
    }
    if (params.type) confirmationParams.set("type", params.type);

    redirect(`/api/auth/confirm?${confirmationParams.toString()}`);
  }

  redirect("/landing");
}
