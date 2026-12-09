import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

type PushPayload = {
  id: string;
  user_id: string;
  title: string;
  description: string;
  href?: string | null;
  category?: string;
};

function validSecret(received: string | null, expected: string) {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const expected = process.env.ABIJOB_PUSH_WEBHOOK_SECRET;
  if (!expected || !validSecret(request.headers.get("x-abijob-push-auth"), expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    return NextResponse.json({ error: "Push delivery is not configured." }, { status: 503 });
  }

  const payload = await request.json() as PushPayload;
  if (!payload?.user_id || !payload.title || !payload.id) {
    return NextResponse.json({ error: "Invalid notification payload." }, { status: 400 });
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  const admin = createAdminClient();
  const { data: subscriptions, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", payload.user_id);

  if (error) {
    console.error("Could not load push subscriptions:", error);
    return NextResponse.json({ error: "Subscription lookup failed." }, { status: 500 });
  }

  const message = JSON.stringify({
    id: payload.id,
    title: payload.title,
    body: payload.description,
    href: typeof payload.href === "string" && payload.href.startsWith("/") && !payload.href.startsWith("//")
      ? payload.href : "/notifications",
    category: payload.category ?? "system",
  });

  const results = await Promise.all((subscriptions ?? []).map(async (row) => {
    try {
      await webpush.sendNotification({
        endpoint: row.endpoint,
        keys: { p256dh: row.p256dh, auth: row.auth },
      }, message, { TTL: 60 * 60 * 24 });
      return { id: row.id, ok: true };
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await admin.from("push_subscriptions").delete().eq("id", row.id);
      }
      console.warn("Push delivery failed for subscription:", statusCode ?? "unknown");
      return { id: row.id, ok: false };
    }
  }));

  return NextResponse.json({
    success: true,
    attempted: results.length,
    delivered: results.filter((item) => item.ok).length,
  });
}
