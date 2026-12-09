"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

const DAILY_KEY = "abijob_subscription_promo_dismissed";

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
}

export default function SubscriptionPromotion() {
  const [open, setOpen] = useState(false);
  const [checkoutType, setCheckoutType] = useState("job_seeker");

  useEffect(() => {
    let cancelled = false;

    async function checkPromotion() {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user || cancelled) return;

        const dismissed = window.localStorage.getItem(`${DAILY_KEY}:${user.id}`);
        if (dismissed === todayKey()) return;

        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();

        const role = String(profile?.role || "").trim().toLowerCase();
        const type = role === "employer"
          ? "employer"
          : ["professional", "skilled_professional", "artisan"].includes(role)
            ? "professional"
            : "job_seeker";

        const response = await fetch("/api/subscription/status", {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!response.ok || cancelled) return;

        const status = await response.json();
        // Do not upsell accounts that currently have trial or paid access.
        if (status?.hasPlatformAccess === true || status?.hasAccess === true) return;

        if (!cancelled) {
          setCheckoutType(type);
          setOpen(true);
        }
      } catch (error) {
        console.error("Subscription promotion check failed:", error);
      }
    }

    void checkPromotion();
    return () => { cancelled = true; };
  }, []);

  function dismiss() {
    try {
      // Scope the daily dismissal to the signed-in account.
      void createClient().auth.getUser().then(({ data }) => {
        if (data.user) {
          window.localStorage.setItem(`${DAILY_KEY}:${data.user.id}`, todayKey());
        }
      });
    } catch (error) {
      console.error("Could not save promotion dismissal:", error);
    }
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
      style={{
        position: "fixed", inset: 0, zIndex: 10000,
        display: "grid", placeItems: "center", padding: 20,
        background: "rgba(4, 20, 13, .68)", backdropFilter: "blur(4px)",
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="abijob-subscription-title"
        style={{
          position: "relative", width: "min(100%, 460px)",
          padding: "32px 26px 26px", borderRadius: 22,
          background: "#f7f8f3", color: "#17251d",
          boxShadow: "0 24px 80px rgba(0,0,0,.28)",
          fontFamily: "inherit",
        }}
      >
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close subscription promotion"
          style={{
            position: "absolute", top: 14, right: 16, border: 0,
            background: "transparent", color: "#526258",
            fontSize: 26, cursor: "pointer", lineHeight: 1,
          }}
        >×</button>

        <div style={{
          display: "inline-flex", padding: "7px 12px", borderRadius: 999,
          background: "#d7f078", color: "#103c2b", fontSize: 12,
          fontWeight: 800, letterSpacing: ".06em",
        }}>ABIJOB MEMBERSHIP</div>

        <h2 id="abijob-subscription-title" style={{
          margin: "18px 0 10px", color: "#103c2b",
          fontSize: "clamp(25px, 6vw, 32px)", lineHeight: 1.12,
        }}>More opportunities start with Abijob.</h2>
        <p style={{
          margin: "0 0 22px", color: "#526258", fontSize: 15, lineHeight: 1.6,
        }}>
          Unlock the full Abijob experience and make the most of every opportunity.
        </p>

        <div style={{
          display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12,
          marginBottom: 20,
        }}>
          <div style={{
            padding: 16, border: "1px solid #dce4d9", borderRadius: 14,
            background: "#fff",
          }}>
            <span style={{ display: "block", color: "#647268", fontSize: 12 }}>Monthly</span>
            <strong style={{ display: "block", marginTop: 5, color: "#103c2b", fontSize: 22 }}>₦2,000</strong>
            <span style={{ color: "#647268", fontSize: 12 }}>per month</span>
          </div>
          <div style={{
            padding: 16, border: "2px solid #176b45", borderRadius: 14,
            background: "#fff",
          }}>
            <span style={{ display: "block", color: "#647268", fontSize: 12 }}>Annual · Save 16%</span>
            <strong style={{ display: "block", marginTop: 5, color: "#103c2b", fontSize: 22 }}>₦20,160</strong>
            <span style={{ color: "#647268", fontSize: 12 }}>per year</span>
          </div>
        </div>

        <p style={{ margin: "0 0 18px", color: "#526258", fontSize: 13, lineHeight: 1.5 }}>
          A 30-day free trial may be available to eligible accounts.
        </p>

        <Link
          href={`/subscription?type=${checkoutType === "job_seeker" ? "job_seeker" : checkoutType}`}
          onClick={dismiss}
          style={{
            display: "flex", justifyContent: "center", alignItems: "center",
            width: "100%", minHeight: 50, borderRadius: 12,
            background: "#176b45", color: "#fff", textDecoration: "none",
            fontWeight: 800, fontSize: 15,
          }}
        >Subscribe Now</Link>
        <button
          type="button"
          onClick={dismiss}
          style={{
            display: "block", margin: "14px auto 0", padding: 8,
            border: 0, background: "transparent", color: "#647268",
            fontSize: 13, cursor: "pointer",
          }}
        >Maybe later</button>
      </section>
    </div>
  );
}
