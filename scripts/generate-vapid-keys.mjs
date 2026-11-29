import { generateKeyPairSync } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  publicKeyEncoding: { type: "spki", format: "der" },
  privateKeyEncoding: { type: "jwk" },
});

const publicDer = Buffer.from(publicKey);
const uncompressedPublicKey = Buffer.concat([
  Buffer.from([0x04]),
  publicDer.subarray(publicDer.length - 64),
]);

console.log("ABIJOB_VAPID_PUBLIC_KEY=" + uncompressedPublicKey.toString("base64url"));
console.log("ABIJOB_VAPID_PRIVATE_KEY=" + privateKey.d);
console.log("ABIJOB_VAPID_SUBJECT=mailto:YOUR_VERIFIED_SUPPORT_EMAIL");
console.log("\nUse the PUBLIC key as NEXT_PUBLIC_VAPID_PUBLIC_KEY in the web app.");
console.log("Keep the PRIVATE key only in Supabase Edge Function secrets. Never commit it.");
