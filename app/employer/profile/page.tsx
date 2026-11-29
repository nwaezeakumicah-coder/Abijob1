
"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Menu,
  X,
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  Globe,
  Mail,
  MapPin,
  Phone,
  Save,
  Settings,
  Users,
  CalendarDays,
  Upload,
  Share2,
  Bell,
  MessageCircle,
} from "lucide-react";

import Logo from "../../../components/Logo";
import { createClient } from "../../../lib/supabase/client";
import "./profile.css";

type CompanyProfile = {
  companyName: string;
  industry: string;
  companySize: string;
  location: string;
  website: string;
  email: string;
  phone: string;
  founded: string;
  description: string;
  facebook: string;
  instagram: string;
  linkedin: string;
};

type EmployerProfileRecord = {
  user_id: string;
  business_name: string | null;
  business_type: string | null;
  company_size: string | null;
  address: string | null;
  website: string | null;
  business_email: string | null;
  phone: string | null;
  founded_year: number | null;
  description: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  linkedin_url: string | null;
  logo_url: string | null;
};

const defaultProfile: CompanyProfile = {
  companyName: "",
  industry: "Technology",
  companySize: "1–10 employees",
  location: "Aba, Abia State",
  website: "",
  email: "",
  phone: "",
  founded: "",
  description: "",
  facebook: "",
  instagram: "",
  linkedin: "",
};

function nullableText(value: string) {
  return value.trim() || null;
}

export default function EmployerProfilePage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [mobileMenuOpen]);

  const router = useRouter();

  const [profile, setProfile] = useState<CompanyProfile>(defaultProfile);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [currentYear, setCurrentYear] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [companyLogoPreview, setCompanyLogoPreview] = useState("");
  const [companyLogoUrl, setCompanyLogoUrl] = useState("");
  const [pendingLogo, setPendingLogo] = useState<File | null>(null);
  const lastSavedProfileRef = useRef("");

  useEffect(() => {
    let active = true;

    async function loadCompanyProfile() {
      setCurrentYear(new Date().getFullYear());

      try {
        const supabase = createClient();

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) {
          throw authError;
        }

        if (!user) {
          router.replace("/login?redirect=/employer/profile");
          return;
        }

        const { data, error } = await supabase
          .from("employer_profiles")
          .select(
            "user_id, business_name, business_type, company_size, address, website, business_email, phone, founded_year, description, facebook_url, instagram_url, linkedin_url, logo_url"
          )
          .eq("user_id", user.id)
          .maybeSingle();

        if (error) {
          throw error;
        }

        if (!active) return;

        const company = data as EmployerProfileRecord | null;

        if (company) {
          const loadedProfile: CompanyProfile = {
            companyName: company.business_name ?? "",
            industry: company.business_type ?? "Technology",
            companySize: company.company_size ?? "1–10 employees",
            location: company.address ?? "",
            website: company.website ?? "",
            email: company.business_email ?? "",
            phone: company.phone ?? "",
            founded: company.founded_year?.toString() ?? "",
            description: company.description ?? "",
            facebook: company.facebook_url ?? "",
            instagram: company.instagram_url ?? "",
            linkedin: company.linkedin_url ?? "",
          };
          setCompanyLogoUrl(company.logo_url ?? "");
          setCompanyLogoPreview(company.logo_url ?? "");
          setProfile(loadedProfile);
          lastSavedProfileRef.current = JSON.stringify(loadedProfile);
        }
      } catch (error) {
        console.error("Employer profile loading error:", error);

        if (active) {
          setSaveError(
            "We couldn't load your company profile. Please refresh the page and try again."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadCompanyProfile();

    return () => {
      active = false;
    };
  }, [router]);

  function handleCompanyLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];

    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setSaveError("Please select a JPG, PNG or WEBP image.");
      event.currentTarget.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setSaveError("Your company logo must be 5MB or smaller.");
      event.currentTarget.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCompanyLogoPreview(reader.result);
        setPendingLogo(file);
        setSaveError("");
        setSaved(false);
      }
    };

    reader.onerror = () => {
      setSaveError("We couldn't preview that image. Please try another file.");
    };

    reader.readAsDataURL(file);
    event.currentTarget.value = "";
  }

  function updateField<K extends keyof CompanyProfile>(
    field: K,
    value: CompanyProfile[K]
  ) {
    setProfile((current) => ({
      ...current,
      [field]: value,
    }));

    setSaved(false);
    setSaveError("");
  }

  async function handleSave() {
    if (loading || saving) return;

    if (!profile.companyName.trim()) {
      setSaveError("Please enter your company name before saving.");
      return;
    }

    const foundedYear = profile.founded.trim()
      ? Number(profile.founded)
      : null;

    if (
      foundedYear !== null &&
      (!Number.isInteger(foundedYear) ||
        foundedYear < 1800 ||
        foundedYear > (currentYear ?? new Date().getFullYear()))
    ) {
      setSaveError("Please enter a valid year established.");
      return;
    }

    setSaving(true);
    setSaved(false);
    setSaveError("");
    let uploadedLogoPath = "";

    try {
      const supabase = createClient();

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        router.replace("/login?redirect=/employer/profile");
        return;
      }

      let nextLogoUrl = companyLogoUrl;

      if (pendingLogo) {
        const extension = pendingLogo.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        uploadedLogoPath = `employer-logos/${user.id}/${crypto.randomUUID()}.${extension}`;
        const { error: logoUploadError } = await supabase.storage
          .from("abi-job-public-images")
          .upload(uploadedLogoPath, pendingLogo, {
            contentType: pendingLogo.type,
            cacheControl: "3600",
            upsert: false,
          });
        if (logoUploadError) throw logoUploadError;
        nextLogoUrl = supabase.storage
          .from("abi-job-public-images")
          .getPublicUrl(uploadedLogoPath).data.publicUrl;
      }

      const profileData = {
        user_id: user.id,
        logo_url: nextLogoUrl || null,
        business_name: nullableText(profile.companyName),
        business_type: nullableText(profile.industry),
        company_size: nullableText(profile.companySize),
        address: nullableText(profile.location),
        website: nullableText(profile.website),
        business_email: nullableText(profile.email),
        phone: nullableText(profile.phone),
        founded_year: foundedYear,
        description: nullableText(profile.description),
        facebook_url: nullableText(profile.facebook),
        instagram_url: nullableText(profile.instagram),
        linkedin_url: nullableText(profile.linkedin),
      };

      const { data: existingProfile, error: lookupError } = await supabase
        .from("employer_profiles")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (lookupError) throw lookupError;

      if (existingProfile) {
        const { error: updateError } = await supabase
          .from("employer_profiles")
          .update({
            business_name: profileData.business_name,
            business_type: profileData.business_type,
            company_size: profileData.company_size,
            address: profileData.address,
            website: profileData.website,
            business_email: profileData.business_email,
            phone: profileData.phone,
            founded_year: profileData.founded_year,
            description: profileData.description,
            facebook_url: profileData.facebook_url,
            instagram_url: profileData.instagram_url,
            linkedin_url: profileData.linkedin_url,
            logo_url: profileData.logo_url,
          })
          .eq("user_id", user.id)
          .select("user_id")
          .single();

        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase
          .from("employer_profiles")
          .insert(profileData)
          .select("user_id")
          .single();

        if (insertError) throw insertError;
      }

      const previousLogoUrl = companyLogoUrl;
      setCompanyLogoUrl(nextLogoUrl);
      if (nextLogoUrl) setCompanyLogoPreview(nextLogoUrl);
      setPendingLogo(null);
      if (previousLogoUrl && previousLogoUrl !== nextLogoUrl) {
        const oldPath = previousLogoUrl.split("/abi-job-public-images/")[1]?.split("?")[0];
        if (oldPath) {
          const { error: oldLogoError } = await supabase.storage
            .from("abi-job-public-images")
            .remove([decodeURIComponent(oldPath)]);
          if (oldLogoError) console.error("Old company logo could not be removed:", oldLogoError);
        }
      }
      lastSavedProfileRef.current = JSON.stringify(profile);
      window.dispatchEvent(new Event("abijob:profile-updated"));
      setSaved(true);
      setSaveError("");
    } catch (error) {
      if (uploadedLogoPath) {
        const { error: cleanupError } = await createClient().storage
          .from("abi-job-public-images")
          .remove([uploadedLogoPath]);
        if (cleanupError) console.error("Uploaded company logo cleanup failed:", cleanupError);
      }
      console.error("Employer profile save error:", error);

      setSaveError(
        error instanceof Error
          ? error.message
          : "Your company profile could not be saved. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (loading || saving || !profile.companyName.trim()) return;
    const snapshot = JSON.stringify(profile);
    if (snapshot === lastSavedProfileRef.current) return;

    const timeout = window.setTimeout(() => {
      void handleSave();
    }, 300);

    return () => window.clearTimeout(timeout);
  }, [profile, loading, saving]);

  return (
    <main className="employer-profile-page">
      {mobileMenuOpen && (
        <button
                type="button"
                className="employer-mobile-menu-overlay"
                aria-label="Close employer navigation"
                tabIndex={mobileMenuOpen ? 0 : -1}
                onClick={() => setMobileMenuOpen(false)}
              />
      )}
      <aside
        className={`employer-profile-sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setMobileMenuOpen(false);
        }}
      >
        <button
          type="button"
          className="employer-mobile-menu-close"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
        >
          <X size={21} />
        </button>
        <div className="employer-profile-brand">
          <Logo href="/" size="medium" light />
        </div>

        <div className="employer-profile-company">
          <div className="employer-profile-company-icon">
            {companyLogoPreview ? <img src={companyLogoPreview} alt="" /> : <Building2 size={21} />}
          </div>

          <div>
            <strong>{profile.companyName || "Your Company"}</strong>
            <span>Employer account</span>
          </div>
        </div>

        <p className="employer-profile-nav-label">WORKSPACE</p>

        <nav className="employer-profile-nav">
          <Link href="/employer/dashboard">
            <BriefcaseBusiness size={18} />
            <span>Overview</span>
          </Link>

          <Link href="/employer/jobs">
            <BriefcaseBusiness size={18} />
            <span>My job posts</span>
          </Link>

          <Link href="/employer/applicants">
            <Users size={18} />
            <span>Applicants</span>
          </Link>

          <Link href="/employer/messages">
            <MessageCircle size={18} />
            <span>Messages</span>
          </Link>

          <Link href="/employer/notifications">
            <Bell size={18} />
            <span>Notifications</span>
          </Link>

          <Link href="/employer/profile" className="active">
            <Building2 size={18} />
            <span>Company profile</span>
          </Link>
        </nav>

        <p className="employer-profile-nav-label employer-profile-preferences">
          PREFERENCES
        </p>

        <nav className="employer-profile-nav">
          <Link href="/employer/settings">
            <Settings size={18} />
            <span>Settings</span>
          </Link>
        </nav>

        <div className="employer-profile-sidebar-bottom">
          <div className="employer-profile-help">
            <div className="employer-profile-help-icon">
              <Users size={19} />
            </div>

            <strong>Need a hand?</strong>

            <p>
              Need help presenting your business to job seekers?
              Visit our help centre.
            </p>

            <Link href="/support">Visit help centre →</Link>
          </div>

          <Link href="/" className="employer-profile-back">
            <ArrowLeft size={16} />
            Back to Abi Job
          </Link>
        </div>
      </aside>

      <section className="employer-profile-main">
        <header className="employer-profile-topbar">
          <button
            type="button"
            className="employer-mobile-menu-toggle"
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu size={22} />
          </button>
          <div>
            <span>EMPLOYER WORKSPACE</span>
            <p>Build your company&apos;s presence on Abi Job</p>
          </div>

          <div className="employer-profile-account">
            <div className="employer-profile-account-icon">
              {companyLogoPreview ? <img src={companyLogoPreview} alt="" /> : <Building2 size={18} />}
            </div>

            <div>
              <strong>{profile.companyName || "Your Company"}</strong>
              <small>Employer</small>
            </div>

            <ChevronDown size={16} />
          </div>
        </header>

        <div className="employer-profile-content">
          <div className="employer-profile-heading">
            <div>
              <span className="employer-profile-kicker">
                BUSINESS IDENTITY
              </span>

              <h1>Company profile</h1>

              <p>
                Introduce your business and help talented people
                understand who you are.
              </p>
            </div>

            <button
              type="button"
              className="employer-profile-save-top"
              onClick={handleSave}
              disabled={loading || saving}
            >
              <Save size={17} />
              {saving ? "Saving..." : "Save changes"}
            </button>
          </div>

          {loading && (
            <div className="employer-profile-save-message" role="status">
              Loading your company profile...
            </div>
          )}

          <section className="employer-profile-banner">
            <div className="employer-profile-banner-art">
              <div className="employer-profile-banner-circle circle-one" />
              <div className="employer-profile-banner-circle circle-two" />

              <div className="employer-profile-banner-content">
                <span>YOUR BUSINESS. YOUR STORY.</span>
                <h2>Make your company stand out.</h2>
                <p>
                  A complete profile helps candidates discover
                  your business and trust your opportunities.
                </p>
              </div>
            </div>

            <div className="employer-profile-logo-area">
              <div className="employer-profile-company-logo">
                {companyLogoPreview ? (
                  <div
                    role="img"
                    aria-label="Selected company logo preview"
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: "inherit",
                      backgroundImage: `url("${companyLogoPreview}")`,
                      backgroundPosition: "center",
                      backgroundSize: "cover",
                      backgroundRepeat: "no-repeat",
                    }}
                  />
                ) : (
                  <Building2 size={34} />
                )}

                <input
                  id="employer-company-logo-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleCompanyLogoChange}
                  hidden
                />

                <label
                  htmlFor="employer-company-logo-input"
                  aria-label="Choose company logo"
                  title="Choose company logo"
                  style={{
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Camera size={15} />
                </label>
              </div>

              <div className="employer-profile-company-summary">
                <strong>{profile.companyName || "Your Company"}</strong>
                <span>
                  {profile.industry} · {profile.location || "Location not added"}
                </span>
              </div>

              <span className="employer-profile-completion">
                <CheckCircle2 size={15} />
                Profile editor
              </span>
            </div>
          </section>

          <section className="employer-profile-card">
            <div className="employer-profile-section-heading">
              <div className="employer-profile-section-icon">
                <Building2 size={19} />
              </div>

              <div>
                <h2>Company information</h2>
                <p>Basic details about your business.</p>
              </div>
            </div>

            <div className="employer-profile-form-grid">
              <label className="employer-profile-field">
                <span>Company name</span>
                <input
                  type="text"
                  value={profile.companyName}
                  onChange={(e) => updateField("companyName", e.target.value)}
                  placeholder="Enter your company name"
                  maxLength={150}
                />
              </label>

              <label className="employer-profile-field">
                <span>Industry</span>
                <select
                  value={profile.industry}
                  onChange={(e) => updateField("industry", e.target.value)}
                >
                  <option>Technology</option>
                  <option>Fashion and textiles</option>
                  <option>Manufacturing</option>
                  <option>Retail and commerce</option>
                  <option>Hospitality and tourism</option>
                  <option>Education</option>
                  <option>Healthcare</option>
                  <option>Finance</option>
                  <option>Media and entertainment</option>
                  <option>Construction</option>
                  <option>Other</option>
                </select>
              </label>

              <label className="employer-profile-field">
                <span>Company size</span>
                <select
                  value={profile.companySize}
                  onChange={(e) => updateField("companySize", e.target.value)}
                >
                  <option>1–10 employees</option>
                  <option>11–50 employees</option>
                  <option>51–200 employees</option>
                  <option>201–500 employees</option>
                  <option>501–1,000 employees</option>
                  <option>1,000+ employees</option>
                </select>
              </label>

              <label className="employer-profile-field">
                <span>Business location</span>
                <div className="employer-profile-input-icon">
                  <MapPin size={16} />
                  <input
                    type="text"
                    value={profile.location}
                    onChange={(e) => updateField("location", e.target.value)}
                    placeholder="City, State"
                  />
                </div>
              </label>

              <label className="employer-profile-field">
                <span>Year established</span>
                <div className="employer-profile-input-icon">
                  <CalendarDays size={16} />
                  <input
                    type="number"
                    min="1800"
                    max={currentYear ?? 2100}
                    value={profile.founded}
                    onChange={(e) => updateField("founded", e.target.value)}
                    placeholder="e.g. 2022"
                  />
                </div>
              </label>

              <label className="employer-profile-field">
                <span>Company website</span>
                <div className="employer-profile-input-icon">
                  <Globe size={16} />
                  <input
                    type="url"
                    value={profile.website}
                    onChange={(e) => updateField("website", e.target.value)}
                    placeholder="https://yourcompany.com"
                  />
                </div>
              </label>
            </div>

            <label className="employer-profile-field employer-profile-description">
              <span>About your company</span>
              <textarea
                value={profile.description}
                onChange={(e) => updateField("description", e.target.value)}
                rows={5}
                maxLength={700}
                placeholder="Tell job seekers about your business..."
              />
              <small>{profile.description.length}/700 characters</small>
            </label>
          </section>

          <section className="employer-profile-card">
            <div className="employer-profile-section-heading">
              <div className="employer-profile-section-icon">
                <Phone size={19} />
              </div>

              <div>
                <h2>Contact information</h2>
                <p>How candidates and customers can reach your business.</p>
              </div>
            </div>

            <div className="employer-profile-form-grid">
              <label className="employer-profile-field">
                <span>Business email</span>
                <div className="employer-profile-input-icon">
                  <Mail size={16} />
                  <input
                    type="email"
                    value={profile.email}
                    onChange={(e) => updateField("email", e.target.value)}
                    placeholder="business@example.com"
                  />
                </div>
              </label>

              <label className="employer-profile-field">
                <span>Business phone number</span>
                <div className="employer-profile-input-icon">
                  <Phone size={16} />
                  <input
                    type="tel"
                    value={profile.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    placeholder="+234..."
                  />
                </div>
              </label>
            </div>
          </section>

          <section className="employer-profile-card">
            <div className="employer-profile-section-heading">
              <div className="employer-profile-section-icon">
                <Globe size={19} />
              </div>

              <div>
                <h2>Social media</h2>
                <p>Connect your company&apos;s social media pages.</p>
              </div>
            </div>

            <div className="employer-profile-form-grid">
              <label className="employer-profile-field">
                <span>Facebook URL</span>
                <div className="employer-profile-input-icon">
                  <Globe size={16} />
                  <input
                    type="url"
                    value={profile.facebook}
                    onChange={(e) => updateField("facebook", e.target.value)}
                    placeholder="https://facebook.com/yourcompany"
                  />
                </div>
              </label>

              <label className="employer-profile-field">
                <span>Instagram URL</span>
                <div className="employer-profile-input-icon">
                  <Globe size={16} />
                  <input
                    type="url"
                    value={profile.instagram}
                    onChange={(e) => updateField("instagram", e.target.value)}
                    placeholder="https://instagram.com/yourcompany"
                  />
                </div>
              </label>

              <label className="employer-profile-field">
                <span>LinkedIn URL</span>
                <div className="employer-profile-input-icon">
                  <Share2 size={16} />
                  <input
                    type="url"
                    value={profile.linkedin}
                    onChange={(e) => updateField("linkedin", e.target.value)}
                    placeholder="https://linkedin.com/company/yourcompany"
                  />
                </div>
              </label>
            </div>
          </section>

          <section className="employer-profile-upload-card">
            <div className="employer-profile-upload-icon">
              <Upload size={22} />
            </div>

            <div>
              <h3>Company branding</h3>
              <p>
                Your company logo is stored securely as a public brand image and
                appears across employer listings and your workspace.
              </p>
            </div>

            <span>
              {pendingLogo ? "Ready to save" : companyLogoUrl ? "Logo saved" : "No logo uploaded"}
            </span>
          </section>

          <div className="employer-profile-bottom-actions">
            <span>
              <CheckCircle2 size={16} />
              {saved
                ? "Your changes are saved to Abi Job."
                : "Your company details are stored securely in Abi Job."}
            </span>

            <button
              type="button"
              onClick={handleSave}
              disabled={loading || saving}
            >
              <Save size={17} />
              {saving ? "Saving..." : "Save company profile"}
            </button>
          </div>

          {saved && (
            <div className="employer-profile-save-message" role="status">
              <CheckCircle2 size={17} />
              Your company profile has been saved successfully.
            </div>
          )}

          {saveError && (
            <div className="employer-profile-error-message" role="alert">
              {saveError}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
