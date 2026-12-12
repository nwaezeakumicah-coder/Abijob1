import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";

async function getActiveAdminUncached() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) redirect("/login");

  const { data: admin, error } = await supabase.rpc("get_current_admin_context", {
    p_phone: null,
    p_record_login: false,
  });

  if (error || !admin || admin.status !== "active") {
    await supabase.auth.signOut();
    redirect("/login?error=not-authorized");
  }

  return {
    id: admin.id as string,
    email: admin.email as string,
    role: admin.role as string,
    status: admin.status as string,
    permissions: (admin.permissions ?? []) as string[],
  };
}

export const getActiveAdmin = cache(getActiveAdminUncached);
