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

function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  let uploadedPath: string | null = null;

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return response({ error: "Your session has expired. Please sign in again." }, 401);
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, cv_path")
      .eq("id", user.id)
      .single();

    if (profileError || !profile) {
      return response({ error: "Your account profile could not be verified." }, 403);
    }

    if (profile.role !== "job_seeker" && profile.role !== "professional") {
      return response({ error: "Only Job Seekers and Skilled Professionals can upload a CV." }, 403);
    }

    const formData = await request.formData();
    const entry = formData.get("file");

    if (!(entry instanceof File)) {
      return response({ error: "Please select a CV file to upload." }, 400);
    }

    const originalName = entry.name.split(/[\\/]/).pop() || "cv";
    const extension = originalName.split(".").pop()?.toLowerCase() || "";
    const contentType = CV_TYPES[extension];

    if (!contentType) {
      return response({ error: "Please select a PDF, DOC or DOCX CV." }, 400);
    }

    if (entry.size === 0) {
      return response({ error: "The selected CV file is empty." }, 400);
    }

    if (entry.size > MAX_CV_SIZE) {
      return response({ error: "Your CV must not exceed 5MB." }, 400);
    }

    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
    uploadedPath = `${user.id}/cv/${crypto.randomUUID()}_${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(uploadedPath, entry, {
        contentType,
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("Profile CV storage upload failed:", uploadError);
      return response({ error: "The CV could not be stored. Please try again." }, 502);
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ cv_path: uploadedPath })
      .eq("id", user.id);

    if (updateError) {
      console.error("Profile CV path update failed:", updateError);
      await supabase.storage.from(BUCKET).remove([uploadedPath]);
      uploadedPath = null;
      return response({ error: "The CV uploaded, but your profile could not be updated. Please try again." }, 500);
    }

    const oldPath = profile.cv_path as string | null;
    if (oldPath && oldPath !== uploadedPath && oldPath.startsWith(`${user.id}/cv/`)) {
      const { error: removeOldError } = await supabase.storage
        .from(BUCKET)
        .remove([oldPath]);

      if (removeOldError) {
        console.error("Previous profile CV could not be removed:", removeOldError);
      }
    }

    const { data: signedData, error: signedError } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(uploadedPath, 60 * 60);

    if (signedError) {
      console.error("Profile CV signed URL creation failed:", signedError);
    }

    return response({
      success: true,
      path: uploadedPath,
      signedUrl: signedData?.signedUrl ?? "",
      fileName: originalName,
    });
  } catch (error) {
    console.error("Profile CV API error:", error);

    if (uploadedPath) {
      try {
        const supabase = await createClient();
        await supabase.storage.from(BUCKET).remove([uploadedPath]);
      } catch (cleanupError) {
        console.error("Profile CV cleanup failed:", cleanupError);
      }
    }

    return response({ error: "The CV upload could not be completed. Please try again." }, 500);
  }
}
