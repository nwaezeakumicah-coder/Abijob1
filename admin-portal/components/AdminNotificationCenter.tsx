"use client";

import { useEffect, useState } from "react";
import { Bell, Smartphone, X } from "lucide-react";
import { createClient } from "../lib/supabase/client";

type Notice = { id: string; title: string; description: string; href: string | null };
const supabase = createClient();

function decodeVapidKey(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export default function AdminNotificationCenter() {
  const [userId, setUserId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (mounted) setUserId(data.user?.id ?? null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setUserId(session?.user?.id ?? null);
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`admin-notifications-${userId}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "notifications",
        filter: `user_id=eq.${userId}`,
      }, (event) => {
        const row = event.new as Notice;
        if (!row.id || !row.title) return;
        setNotice(row);
        window.setTimeout(() => setNotice((current) => current?.id === row.id ? null : current), 9000);
      }).subscribe();

    if ("serviceWorker" in navigator && "PushManager" in window) {
      void navigator.serviceWorker.register("/sw.js")
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setPushEnabled(Boolean(sub)))
        .catch((error) => console.warn("Admin push registration unavailable:", error));
    }
    return () => { void supabase.removeChannel(channel); };
  }, [userId]);

  const enablePush = async () => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("This browser does not support phone push alerts.");
      }
      if (!window.isSecureContext) throw new Error("Phone alerts require the secure admin website.");
      if (await Notification.requestPermission() !== "granted") {
        throw new Error("Allow notifications for the Abijob Admin Portal in browser settings.");
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!key) throw new Error("Push keys are not configured for this portal.");
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: decodeVapidKey(key) as BufferSource,
        });
      }
      const json = subscription.toJSON();
      const { error } = await supabase.from("push_subscriptions").upsert({
        user_id: userId,
        endpoint: json.endpoint,
        p256dh: json.keys?.p256dh,
        auth: json.keys?.auth,
        user_agent: navigator.userAgent,
        updated_at: new Date().toISOString(),
      }, { onConflict: "endpoint" });
      if (error) throw error;
      setPushEnabled(true);
      setMessage("Phone alerts are enabled for this admin device.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not enable phone alerts.");
    } finally { setBusy(false); }
  };

  if (!userId) return null;
  return (
    <div style={{ position: "fixed", right: 20, bottom: 20, zIndex: 1500, display: "grid", justifyItems: "end", gap: 9 }}>
      <button type="button" onClick={() => void enablePush()} disabled={busy || pushEnabled}
        style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "11px 15px", borderRadius: 999, border: "1px solid #dce6df", background: pushEnabled ? "#176b45" : "#fff", color: pushEnabled ? "#fff" : "#244333", fontWeight: 700, fontSize: 12, boxShadow: "0 8px 28px rgba(16,60,43,.12)", cursor: busy || pushEnabled ? "default" : "pointer" }}>
        <Smartphone size={16} /> {busy ? "Enabling…" : pushEnabled ? "Phone alerts on" : "Enable phone alerts"}
      </button>
      {message && <span role="status" style={{ maxWidth: 300, background: "#fff", color: "#476052", padding: "9px 12px", borderRadius: 10, fontSize: 11, boxShadow: "0 6px 22px rgba(16,60,43,.1)" }}>{message}</span>}
      {notice && <div role="status" aria-live="polite" style={{ display: "flex", gap: 10, alignItems: "flex-start", width: "min(370px,calc(100vw - 32px))", padding: 15, border: "1px solid #dce9df", borderRadius: 14, background: "#fff", color: "#17251d", boxShadow: "0 16px 48px rgba(9,39,25,.2)" }}>
        <Bell size={20} color="#176b45" />
        <a href={notice.href?.startsWith("/") && !notice.href.startsWith("//") ? notice.href : "/dashboard"} style={{ flex: 1, color: "inherit", textDecoration: "none" }}>
          <strong style={{ display: "block", fontSize: 13 }}>{notice.title}</strong>
          <span style={{ display: "block", marginTop: 4, fontSize: 12, color: "#607066" }}>{notice.description}</span>
          <small style={{ display: "block", marginTop: 6, color: "#176b45", fontWeight: 700 }}>New platform activity · View</small>
        </a>
        <button type="button" aria-label="Dismiss alert" onClick={() => setNotice(null)} style={{ border: 0, background: "transparent", cursor: "pointer", color: "#718078" }}><X size={17} /></button>
      </div>}
    </div>
  );
}
