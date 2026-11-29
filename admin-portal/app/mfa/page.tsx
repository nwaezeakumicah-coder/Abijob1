import { redirect } from "next/navigation";

/** Authenticator-app verification has been disabled for Abijob. */
export default function DisabledAuthenticatorPage() {
  redirect("/dashboard");
}
