import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../lib/supabase/server";

export async function GET(request: NextRequest) {
  const loginUrl = new URL("/login", request.url);
  const supabase = await createClient();

  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      loginUrl.searchParams.set("error", "authentication-required");
      return NextResponse.redirect(loginUrl);
    }

    const { data: admin, error } = await supabase.rpc("get_current_admin_context", {
      p_phone: null,
      p_record_login: true,
    });

    if (error || !admin || admin.status !== "active") {
      console.error("Administrator authentication verification failed:", error);
      await supabase.auth.signOut();
      loginUrl.searchParams.set("error", "not-authorized");
      return NextResponse.redirect(loginUrl);
    }

    return NextResponse.redirect(new URL("/dashboard", request.url));
  } catch (error) {
    console.error("Administrator authentication completion failed:", error);
    try { await supabase.auth.signOut(); } catch {}
    loginUrl.searchParams.set("error", "authentication-failed");
    return NextResponse.redirect(loginUrl);
  }
}
