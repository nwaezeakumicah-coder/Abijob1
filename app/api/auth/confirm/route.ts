import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";

// Public sign-up confirmation is deliberately limited to public account
// types. Platform administrators are provisioned through the separate,
// invitation-only Admin Portal and must never enter through this flow.
const publicDashboardRoutes: Record<string, string> = {
  job_seeker: "/dashboard",
  professional: "/professional/dashboard",
  employer: "/employer/dashboard",
};

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;

  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type");

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error("Email confirmation error:", error);
      return NextResponse.redirect(
        new URL("/login?error=email_confirmation_failed", origin)
      );
    }
  } else if (tokenHash && (type === "signup" || type === "email")) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });

    if (error) {
      console.error("Email verification error:", error);
      return NextResponse.redirect(
        new URL("/login?error=email_confirmation_failed", origin)
      );
    }
  } else {
    return NextResponse.redirect(
      new URL("/login?error=invalid_confirmation_link", origin)
    );
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    console.error("Confirmation session error:", userError);
    return NextResponse.redirect(
      new URL("/login?error=confirmation_session_failed", origin)
    );
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Confirmation profile lookup failed:", {
      userId: user.id,
      code: profileError.code,
      message: profileError.message,
      details: profileError.details,
      hint: profileError.hint,
    });

    return NextResponse.redirect(
      new URL("/login?error=profile_lookup_failed", origin)
    );
  }

  if (!profile) {
    console.error("Confirmation profile not found:", {
      userId: user.id,
      email: user.email,
    });

    return NextResponse.redirect(
      new URL("/login?error=profile_not_found", origin)
    );
  }

  const destination = publicDashboardRoutes[profile.role];

  if (!destination) {
    console.error("Public confirmation rejected non-public account role:", {
      userId: user.id,
      role: profile.role,
    });

    await supabase.auth.signOut();

    return NextResponse.redirect(
      new URL("/login?error=invalid_public_account_role", origin)
    );
  }

  return NextResponse.redirect(new URL(destination, origin));
}
