import crypto from "node:crypto";

function getVaultKey(): Buffer {
  const secret =
    process.env.VAULT_ENCRYPTION_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    "smv-dev-vault-fallback-key";
  return crypto.createHash("sha256").update(secret).digest();
}

export function maskDocumentNumber(docType: string, rawNumber: string): string {
  const clean = rawNumber.trim().toUpperCase().replace(/\s+/g, "");
  if (!clean) return "XXXX";
  if (docType === "aadhaar") {
    const digits = clean.replace(/\D/g, "");
    const last4 = digits.slice(-4) || clean.slice(-4);
    return `XXXX-XXXX-${last4}`;
  }
  if (clean.length <= 4) {
    return `XXXX${clean}`;
  }
  return `${clean.slice(0, 1)}XXXX${clean.slice(-3)}`;
}

export function encryptDocumentNumber(rawNumber: string): string {
  const clean = rawNumber.trim();
  if (!clean) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getVaultKey(), iv);
  const encrypted = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptDocumentNumber(payload: string): string {
  if (!payload || !payload.includes(".")) return payload || "";
  const [ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) return "";
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getVaultKey(),
      Buffer.from(ivB64, "base64")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}

export async function signVaultStorageUrl(
  projectUrl: string,
  secretKey: string,
  storagePath: string,
  expiresInSeconds = 60
): Promise<string | null> {
  if (!storagePath) return null;
  if (storagePath.startsWith("http://") || storagePath.startsWith("https://")) {
    return storagePath;
  }
  try {
    const res = await fetch(
      `${projectUrl}/storage/v1/object/sign/trip-documents/${storagePath
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
      {
        method: "POST",
        headers: {
          apikey: secretKey,
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: expiresInSeconds }),
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { signedURL?: string };
    if (!data.signedURL) return null;
    return data.signedURL.startsWith("http")
      ? data.signedURL
      : `${projectUrl}/storage/v1${data.signedURL}`;
  } catch {
    return null;
  }
}
