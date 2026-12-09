import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../lib/supabase/server";

export async function GET(request: NextRequest) {
  const loginUrl = new URL("/login", request.url);

  try {
    const code = request.nextUrl.searchParams.get("code");

    if (!code) {
      loginUrl.searchParams.set("error", "authentication-required");
      return NextResponse.redirect(loginUrl);
    }

    const supabase = await createClient();

    // Supabase sends a one-time authorization code to this callback.
    // Exchange it for the authenticated session before checking the user.
    const { error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);

    if (exchangeError) {
      console.error(
        "Administrator sign-in code exchange failed:",
        exchangeError
      );

      loginUrl.searchParams.set("error", "authentication-failed");
      return NextResponse.redirect(loginUrl);
    }

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      await supabase.auth.signOut();
      loginUrl.searchParams.set("error", "authentication-required");
      return NextResponse.redirect(loginUrl);
    }

    // The completion route validates the administrator invitation,
    // activates eligible invited accounts, and checks active status.
    return NextResponse.redirect(
      new URL("/auth/complete", request.url)
    );
  } catch (error) {
    console.error(
      "Administrator authentication callback failed:",
      error
    );

    loginUrl.searchParams.set("error", "authentication-failed");
    return NextResponse.redirect(loginUrl);
  }
}
