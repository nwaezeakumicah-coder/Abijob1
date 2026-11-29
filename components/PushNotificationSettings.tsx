"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, BellOff, Mail, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Props = { userId: string };

function decodeApplicationServerKey(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export default function PushNotificationSettings({ userId }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [busy, setBusy] = useState<"push" | "email" | null>(null);
  const [message, setMessage] = useState("");
  const [supported, setSupported] = useState(false);
  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

  useEffect(() => {
    let active = true;
    const load = async () => {
      setSupported(
        typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window
      );

      const { data, error } = await supabase
        .from("notification_preferences")
        .select("push_enabled,email_enabled")
        .eq("user_id", userId)
        .maybeSingle();

      if (!active) return;
      if (error) {
        console.info("Notification preferences are not available yet:", error.message);
        return;
      }

      setPushEnabled(Boolean(data?.push_enabled));
      setEmailEnabled(data?.email_enabled !== false);

      if ("serviceWorker" in navigator && "PushManager" in window) {
        try {
          const registration = await navigator.serviceWorker.getRegistration("/");
          const subscription = await registration?.pushManager.getSubscription();
          if (active && subscription) setPushEnabled(true);
        } catch {
          // Keep the saved preference as the source of truth.
        }
      }
    };

    void load();
    return () => { active = false; };
  }, [supabase, userId]);

  const savePreferences = async (next: { push_enabled?: boolean; email_enabled?: boolean }) => {
    const { error } = await supabase
      .from("notification_preferences")
      .upsert({ user_id: userId, ...next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw error;
  };

  const togglePush = async () => {
    if (busy) return;
    setBusy("push");
    setMessage("");

    try {
      if (!supported) throw new Error("This browser does not support web push notifications. Try an up-to-date browser.");
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });

      if (pushEnabled) {
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          const endpoint = subscription.endpoint;
          const { error } = await supabase
            .from("notification_push_subscriptions")
            .delete()
            .eq("user_id", userId)
            .eq("endpoint", endpoint);
          if (error) throw error;
          await subscription.unsubscribe();
        }
        await savePreferences({ push_enabled: false });
        setPushEnabled(false);
        setMessage("Phone notifications are turned off for this device.");
      } else {
        if (!vapidKey) throw new Error("Phone notifications are not configured yet. Abijob needs its secure push key before this can be enabled.");
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          throw new Error(permission === "denied"
            ? "Notifications are blocked in your browser settings. Allow them for Abijob, then try again."
            : "Please allow notifications to enable phone alerts.");
        }

        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeApplicationServerKey(vapidKey) as BufferSource,
        });
        const json = subscription.toJSON();
        const keys = json.keys;

        if (!subscription.endpoint || !keys?.p256dh || !keys.auth) {
          await subscription.unsubscribe();
          throw new Error("Your browser did not provide a complete push subscription. Please try again.");
        }

        const { error: subscriptionError } = await supabase
          .from("notification_push_subscriptions")
          .upsert({
            user_id: userId,
            endpoint: subscription.endpoint,
            p256dh: keys.p256dh,
            auth: keys.auth,
            expiration_time: subscription.expirationTime,
            updated_at: new Date().toISOString(),
          }, { onConflict: "endpoint" });

        if (subscriptionError) {
          await subscription.unsubscribe();
          throw subscriptionError;
        }

        await savePreferences({ push_enabled: true });
        setPushEnabled(true);
        setMessage("Phone notifications are enabled on this device.");
      }
    } catch (error) {
      console.error("Could not update phone notification settings:", error);
      setMessage(error instanceof Error ? error.message : "We could not update your phone notification settings.");
    } finally {
      setBusy(null);
    }
  };

  const toggleEmail = async () => {
    if (busy) return;
    setBusy("email");
    setMessage("");
    try {
      await savePreferences({ email_enabled: !emailEnabled });
      setEmailEnabled((current) => !current);
      setMessage(emailEnabled ? "Email notifications are turned off." : "Email notifications are turned on.");
    } catch (error) {
      console.error("Could not update email notification settings:", error);
      setMessage(error instanceof Error ? error.message : "We could not update email notification settings.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="abi-delivery-preferences" aria-label="Notification delivery preferences">
      <div className="abi-delivery-preferences-heading">
        <strong>Stay updated wherever you are</strong>
        <span>Choose how Abijob sends important account updates.</span>
      </div>
      <div className="abi-delivery-preference-row">
        <span className="abi-delivery-preference-icon"><Smartphone size={18} /></span>
        <span className="abi-delivery-preference-copy">
          <strong>Phone notifications</strong>
          <small>{!supported ? "Not supported by this browser" : pushEnabled ? "Enabled on this device" : "Receive alerts when Abijob is not open"}</small>
        </span>
        <button type="button" className={"abi-delivery-toggle" + (pushEnabled ? " is-on" : "")} onClick={() => void togglePush()} disabled={Boolean(busy) || !supported} aria-pressed={pushEnabled}>
          {busy === "push" ? "Saving…" : pushEnabled ? "On" : "Enable"}
        </button>
      </div>
      <div className="abi-delivery-preference-row">
        <span className="abi-delivery-preference-icon"><Mail size={18} /></span>
        <span className="abi-delivery-preference-copy">
          <strong>Email notifications</strong>
          <small>{emailEnabled ? "Important account updates by email" : "Email alerts are turned off"}</small>
        </span>
        <button type="button" className={"abi-delivery-toggle" + (emailEnabled ? " is-on" : "")} onClick={() => void toggleEmail()} disabled={Boolean(busy)} aria-pressed={emailEnabled}>
          {busy === "email" ? "Saving…" : emailEnabled ? "On" : "Off"}
        </button>
      </div>
      {message && <p className="abi-delivery-preference-message" role="status">{message}</p>}
      {!vapidKey && <p className="abi-delivery-preference-note"><BellOff size={14} /> Phone delivery will become available after Abijob's push service is configured.</p>}
    </section>
  );
}
