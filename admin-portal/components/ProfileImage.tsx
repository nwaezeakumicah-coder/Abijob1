"use client";

import { useEffect, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Props = {
  name: string;
  path?: string | null;
};

let browserClient: SupabaseClient | null = null;

function getClient() {
  if (browserClient) return browserClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  browserClient = createClient(url, key);
  return browserClient;
}

function getInitials(name: string) {
  return name.trim().split(/\\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "").join("") || "A";
}

export default function ProfileImage({ name, path }: Props) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setSrc("");
    setFailed(false);

    async function load() {
      const value = path?.trim();
      if (!value) return;
      if (/^https?:\\/\\//i.test(value)) {
        if (active) setSrc(value);
        return;
      }

      const supabase = getClient();
      if (!supabase) return;

      try {
        if (value.startsWith("avatars/") || value.startsWith("employer-logos/")) {
          const { data } = supabase.storage.from("abi-job-public-images").getPublicUrl(value);
          if (active) setSrc(data.publicUrl);
          return;
        }

        const { data, error } = await supabase.storage
          .from("abi-job-profile-files")
          .createSignedUrl(value, 60 * 60);
        if (error) throw error;
        if (active) setSrc(data.signedUrl);
      } catch (error) {
        console.error("Admin profile image could not be loaded:", error);
        if (active) setSrc("");
      }
    }

    void load();
    return () => { active = false; };
  }, [path]);

  return src && !failed ? (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      style={{ display: "block", width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }}
    />
  ) : (
    <span aria-hidden="true">{getInitials(name)}</span>
  );
}
