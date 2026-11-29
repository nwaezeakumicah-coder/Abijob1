import { generateKeyPairSync } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
});
const privateJwk = privateKey.export({ format: "jwk" });
const publicJwk = publicKey.export({ format: "jwk" });

if (!privateJwk.d || !publicJwk.x || !publicJwk.y) {
  throw new Error("Could not export the P-256 VAPID key pair.");
}

const uncompressedPublicKey = Buffer.concat([
  Buffer.from([0x04]),
  Buffer.from(publicJwk.x, "base64url"),
  Buffer.from(publicJwk.y, "base64url"),
]);

console.log("ABIJOB_VAPID_PUBLIC_KEY=" + uncompressedPublicKey.toString("base64url"));
console.log("ABIJOB_VAPID_PRIVATE_KEY=" + privateJwk.d);
console.log("ABIJOB_VAPID_SUBJECT=mailto:YOUR_VERIFIED_SUPPORT_EMAIL");
console.log("\nUse the PUBLIC key as NEXT_PUBLIC_VAPID_PUBLIC_KEY in the web app.");
console.log("Keep the PRIVATE key only in Supabase Edge Function secrets. Never commit it.");
