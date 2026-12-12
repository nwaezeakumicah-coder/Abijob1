import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";

function normalizePhone(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (compact.startsWith("+")) return compact;
  if (compact.startsWith("0")) return `+234${compact.slice(1)}`;
  if (/^234\d+$/.test(compact)) return `+${compact}`;
  return compact;
}

export async function GET(request: NextRequest) {
  try {
    const phone = normalizePhone(request.nextUrl.searchParams.get("phone") ?? "");
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
      return NextResponse.json({ error: "A valid registered phone number is required." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { data, error } = await supabase.rpc("get_current_admin_context", {
      p_phone: phone,
      p_record_login: false,
    });

    if (error || !data) {
      return NextResponse.json({ error: "The supplied details do not match an active administrator account." }, { status: 403 });
    }

    return NextResponse.json({ role: data.role });
  } catch {
    return NextResponse.json({ error: "Unable to verify administrator access." }, { status: 500 });
  }
}
