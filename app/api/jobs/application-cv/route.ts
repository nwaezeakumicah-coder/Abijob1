import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const BUCKET = "abi-job-profile-files";
const MAX_CV_SIZE = 5 * 1024 * 1024;
const CV_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (profileError || !profile || !["job_seeker", "professional"].includes(profile.role)) {
      return NextResponse.json({ error: "Only Job Seekers and Skilled Professionals can upload an application CV." }, { status: 403 });
    }

    const formData = await request.formData();
    const entry = formData.get("file");
    const jobId = formData.get("jobId");

    if (!(entry instanceof File) || typeof jobId !== "string" || !jobId) {
      return NextResponse.json({ error: "A CV file and job reference are required." }, { status: 400 });
    }

    const originalName = entry.name.split(/[\\/]/).pop() || "cv";
    const extension = originalName.split(".").pop()?.toLowerCase() || "";
    const contentType = CV_TYPES[extension];

    if (!contentType || entry.size === 0 || entry.size > MAX_CV_SIZE) {
      return NextResponse.json({ error: "Choose a non-empty PDF, DOC or DOCX CV no larger than 5MB." }, { status: 400 });
    }

    const { data: job, error: jobError } = await supabase
      .from("jobs")
      .select("id")
      .eq("id", jobId)
      .eq("status", "approved")
      .maybeSingle();

    if (jobError || !job) {
      return NextResponse.json({ error: "This vacancy is unavailable or no longer accepting applications." }, { status: 400 });
    }

    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
    const path = `${user.id}/${profile.role}/applications/${crypto.randomUUID()}_${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, entry, { contentType, cacheControl: "3600", upsert: false });

    if (uploadError) {
      console.error("Application CV storage upload failed:", uploadError);
      return NextResponse.json({ error: "The CV could not be stored. Please try again." }, { status: 502 });
    }

    return NextResponse.json({ success: true, path });
  } catch (error) {
    console.error("Application CV upload API error:", error);
    return NextResponse.json({ error: "The CV upload could not be completed. Please try again." }, { status: 500 });
  }
}
