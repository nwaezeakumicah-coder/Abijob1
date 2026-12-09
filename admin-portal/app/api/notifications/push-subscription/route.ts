import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { createAdminClient } from "../../../../lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const body = await request.json();
    const sub = body?.subscription;
    if (typeof sub?.endpoint !== "string" || !sub.endpoint.startsWith("https://") ||
        typeof sub?.keys?.p256dh !== "string" || typeof sub?.keys?.auth !== "string") {
      return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
    }
    const admin = createAdminClient();
    const { data: existing } = await admin.from("push_subscriptions").select("user_id")
      .eq("endpoint", sub.endpoint).maybeSingle();
    if (existing && existing.user_id !== user.id) {
      return NextResponse.json({ error: "This device subscription belongs to another account." }, { status: 409 });
    }
    const { error } = await admin.from("push_subscriptions").upsert({
      user_id: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh,
      auth: sub.keys.auth, user_agent: request.headers.get("user-agent"),
      updated_at: new Date().toISOString(),
    }, { onConflict: "endpoint" });
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin push subscription save failed:", error);
    return NextResponse.json({ error: "Could not enable admin phone alerts." }, { status: 500 });
  }
}
