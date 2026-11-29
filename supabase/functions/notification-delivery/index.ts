import { createClient } from "npm:@supabase/supabase-js@2";

type DeliveryJob = {
  id: number;
  notification_id: string;
  user_id: string;
  channel: "push" | "email";
  attempts: number;
};

type NotificationRow = {
  id: string;
  title: string;
  description: string;
  href: string | null;
  category: string;
};

type PushSubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function toBase64Url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hmac(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", asArrayBuffer(keyBytes), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, asArrayBuffer(data)));
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const blocks: Uint8Array[] = [];
  let previous = new Uint8Array();
  let total = 0;
  for (let counter = 1; total < length; counter++) {
    const input = new Uint8Array(previous.length + info.length + 1);
    input.set(previous, 0);
    input.set(info, previous.length);
    input[input.length - 1] = counter;
    previous = new Uint8Array(await hmac(prk, input));
    blocks.push(previous);
    total += previous.length;
  }
  const output = new Uint8Array(length);
  let offset = 0;
  for (const block of blocks) {
    const take = Math.min(block.length, length - offset);
    output.set(block.subarray(0, take), offset);
    offset += take;
    if (offset === length) break;
  }
  return output;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

async function createVapidToken(endpoint: string): Promise<string> {
  const publicKey = Deno.env.get("ABIJOB_VAPID_PUBLIC_KEY")!;
  const privateKey = fromBase64Url(Deno.env.get("ABIJOB_VAPID_PRIVATE_KEY")!);
  const publicBytes = fromBase64Url(publicKey);
  if (publicBytes.length !== 65 || privateKey.length !== 32) throw new Error("Invalid VAPID key pair.");

  const origin = new URL(endpoint).origin;
  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = toBase64Url(encoder.encode(JSON.stringify({
    aud: origin,
    exp: now + 12 * 60 * 60,
    sub: Deno.env.get("ABIJOB_VAPID_SUBJECT") || "mailto:support@abijob.com",
  })));
  const unsigned = header + "." + payload;

  const jwk = {
    kty: "EC",
    crv: "P-256",
    d: toBase64Url(privateKey),
    x: toBase64Url(publicBytes.slice(1, 33)),
    y: toBase64Url(publicBytes.slice(33, 65)),
    ext: true,
    key_ops: ["sign"],
  };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(unsigned)));
  return unsigned + "." + toBase64Url(signature);
}

async function encryptPushPayload(subscription: PushSubscriptionRow, payload: string) {
  const userPublicKey = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const receiverKey = await crypto.subtle.importKey("raw", asArrayBuffer(userPublicKey), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: receiverKey }, ephemeral.privateKey, 256));
  const serverPublicKey = new Uint8Array(await crypto.subtle.exportKey("raw", ephemeral.publicKey));

  const keyInfo = concat(encoder.encode("WebPush: info\0"), userPublicKey, serverPublicKey);
  const ikm = await hkdfExpand(await hmac(authSecret, sharedSecret), keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = await hkdfExpand(prk, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdfExpand(prk, encoder.encode("Content-Encoding: nonce\0"), 12);

  const plaintext = concat(encoder.encode(payload), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey("raw", asArrayBuffer(cek), "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: asArrayBuffer(nonce) }, aesKey, asArrayBuffer(plaintext)));

  const recordHeader = new Uint8Array(21);
  recordHeader.set(salt, 0);
  new DataView(recordHeader.buffer).setUint32(16, 4096, false);
  recordHeader[20] = serverPublicKey.length;
  return concat(recordHeader, serverPublicKey, ciphertext);
}

async function sendPush(subscription: PushSubscriptionRow, notification: NotificationRow) {
  const body = JSON.stringify({
    title: notification.title,
    body: notification.description,
    href: notification.href || "/notifications",
    tag: notification.id,
  });
  const encrypted = await encryptPushPayload(subscription, body);
  const token = await createVapidToken(subscription.endpoint);
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: "vapid t=" + token + ", k=" + Deno.env.get("ABIJOB_VAPID_PUBLIC_KEY"),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "high",
    },
    body: asArrayBuffer(encrypted),
  });
  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    const error = new Error("Push provider returned " + response.status + ": " + errorText.slice(0, 300));
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

async function sendEmail(to: string, notification: NotificationRow) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("ABIJOB_FROM_EMAIL");
  if (!apiKey || !from) throw new Error("Email delivery is not configured (RESEND_API_KEY / ABIJOB_FROM_EMAIL).");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: notification.title + " | Abijob",
      text: notification.description + "\n\nOpen Abijob: " + (Deno.env.get("ABIJOB_SITE_URL") || "https://abijob1.vercel.app") + (notification.href || "/notifications"),
      html: "<div style='font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#17251d'><div style='background:#103c2b;padding:22px 26px;color:#fff'><strong style='font-size:22px'>Abijob</strong><div style='color:#d7f078;font-size:12px;margin-top:4px'>Opportunity Starts Here</div></div><div style='padding:26px;border:1px solid #e3eae4'><h2 style='font-size:20px'>" + escapeHtml(notification.title) + "</h2><p style='font-size:15px;line-height:1.7'>" + escapeHtml(notification.description) + "</p><a href='" + escapeHtml((Deno.env.get("ABIJOB_SITE_URL") || "https://abijob1.vercel.app") + (notification.href || "/notifications")) + "' style='display:inline-block;background:#176b45;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold'>View in Abijob</a></div></div>",
    }),
  });
  if (!response.ok) throw new Error("Email provider returned " + response.status + ": " + (await response.text()).slice(0, 300));
}

function retryDelay(attempts: number): number {
  return Math.min(60, Math.pow(2, Math.max(0, attempts - 1))) * 60_000;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return Response.json({ error: "Supabase server credentials are missing." }, { status: 500 });

  const authHeader = request.headers.get("Authorization") || "";
  if (authHeader !== "Bearer " + serviceRoleKey) return Response.json({ error: "Unauthorized." }, { status: 401 });

  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: jobs, error: claimError } = await supabase.rpc("claim_notification_delivery_jobs", { p_limit: 25 });
  if (claimError) return Response.json({ error: claimError.message }, { status: 500 });

  let delivered = 0;
  let failed = 0;
  let skipped = 0;

  for (const job of (jobs || []) as DeliveryJob[]) {
    try {
      const [{ data: notification, error: notificationError }, { data: preferences }] = await Promise.all([
        supabase.from("notifications").select("id,title,description,href,category").eq("id", job.notification_id).maybeSingle(),
        supabase.from("notification_preferences").select("push_enabled,email_enabled").eq("user_id", job.user_id).maybeSingle(),
      ]);
      if (notificationError) throw notificationError;
      if (!notification) {
        await supabase.from("notification_delivery_queue").update({ status: "skipped", locked_at: null, last_error: "Notification no longer exists." }).eq("id", job.id);
        skipped++;
        continue;
      }

      if (job.channel === "email") {
        if (preferences?.email_enabled === false) {
          await supabase.from("notification_delivery_queue").update({ status: "skipped", locked_at: null }).eq("id", job.id);
          skipped++;
          continue;
        }
        const { data: userData, error: userError } = await supabase.auth.admin.getUserById(job.user_id);
        if (userError) throw userError;
        const email = userData.user?.email;
        if (!email) {
          await supabase.from("notification_delivery_queue").update({ status: "skipped", locked_at: null, last_error: "Recipient has no email address." }).eq("id", job.id);
          skipped++;
          continue;
        }
        await sendEmail(email, notification as NotificationRow);
      } else {
        if (preferences?.push_enabled === false) {
          await supabase.from("notification_delivery_queue").update({ status: "skipped", locked_at: null }).eq("id", job.id);
          skipped++;
          continue;
        }
        const { data: subscriptions, error: subscriptionsError } = await supabase
          .from("notification_push_subscriptions")
          .select("id,endpoint,p256dh,auth")
          .eq("user_id", job.user_id);
        if (subscriptionsError) throw subscriptionsError;
        if (!subscriptions?.length) {
          await supabase.from("notification_delivery_queue").update({ status: "skipped", locked_at: null, last_error: "No active device subscriptions." }).eq("id", job.id);
          skipped++;
          continue;
        }

        let pushErrors = 0;
        for (const subscription of subscriptions as PushSubscriptionRow[]) {
          try {
            await sendPush(subscription, notification as NotificationRow);
            await supabase.from("notification_push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", subscription.id);
          } catch (error) {
            const status = (error as Error & { status?: number }).status;
            if (status === 404 || status === 410) {
              await supabase.from("notification_push_subscriptions").delete().eq("id", subscription.id);
            } else {
              pushErrors++;
            }
          }
        }
        if (pushErrors) throw new Error(pushErrors + " device push delivery attempt(s) failed.");
      }

      await supabase.from("notification_delivery_queue").update({ status: "delivered", delivered_at: new Date().toISOString(), locked_at: null, last_error: null }).eq("id", job.id);
      delivered++;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown delivery error.";
      const attempts = job.attempts || 1;
      const exhausted = attempts >= 6;
      await supabase.from("notification_delivery_queue").update({
        status: exhausted ? "failed" : "pending",
        locked_at: null,
        available_at: new Date(Date.now() + retryDelay(attempts)).toISOString(),
        last_error: message.slice(0, 1000),
      }).eq("id", job.id);
      failed++;
    }
  }

  return Response.json({ processed: (jobs || []).length, delivered, failed, skipped });
});
