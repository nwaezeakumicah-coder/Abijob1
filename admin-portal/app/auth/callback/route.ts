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
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) {
      console.error("Administrator authentication code exchange failed:", exchangeError);
      loginUrl.searchParams.set("error", "authentication-failed");
      return NextResponse.redirect(loginUrl);
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      await supabase.auth.signOut();
      loginUrl.searchParams.set("error", "authentication-required");
      return NextResponse.redirect(loginUrl);
    }

    const requestedNext = request.nextUrl.searchParams.get("next");
    const next = requestedNext === "/auth/set-password" ? requestedNext : "/auth/complete";
    return NextResponse.redirect(new URL(next, request.url));
  } catch (error) {
    console.error("Administrator authentication callback failed:", error);
    loginUrl.searchParams.set("error", "authentication-failed");
    return NextResponse.redirect(loginUrl);
  }
}
