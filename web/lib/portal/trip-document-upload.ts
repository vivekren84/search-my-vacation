export const MAX_TRIP_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const IMAGE_COMPRESS_TARGET_BYTES = 3 * 1024 * 1024; // 3 MB

const COMPRESSIBLE_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    if (res.status === 413) {
      return { ok: false, message: "File exceeds server upload limit (4.5 MB)." };
    }
    return { ok: false, message: text.slice(0, 200) };
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Automatically compresses images larger than 3 MB in the browser before upload.
 * PDFs and DOCX files are left untouched to preserve selectable text, links, and formatting.
 */
export async function compressImageIfNeeded(file: File): Promise<File> {
  if (!COMPRESSIBLE_IMAGE_TYPES.has(file.type.toLowerCase()) || file.size <= IMAGE_COMPRESS_TARGET_BYTES) {
    return file;
  }
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image for compression."));
      el.src = objectUrl;
    });

    const maxDim = 2400;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    const targetMime = file.type === "image/webp" ? "image/webp" : "image/jpeg";
    const qualities = [0.85, 0.72, 0.6, 0.48];
    let bestBlob: Blob | null = null;

    for (const scale of [1, 0.75]) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      for (const q of qualities) {
        const blob = await canvasToBlob(canvas, targetMime, q);
        if (!blob) continue;
        if (!bestBlob || blob.size < bestBlob.size) {
          bestBlob = blob;
        }
        if (blob.size <= IMAGE_COMPRESS_TARGET_BYTES) {
          const ext = targetMime === "image/webp" ? ".webp" : ".jpg";
          const nextName = file.name.replace(/\.[^.]+$/, "") + ext;
          return new File([blob], nextName, { type: targetMime, lastModified: Date.now() });
        }
      }
    }

    if (bestBlob && bestBlob.size < file.size) {
      const ext = targetMime === "image/webp" ? ".webp" : ".jpg";
      const nextName = file.name.replace(/\.[^.]+$/, "") + ext;
      return new File([bestBlob], nextName, { type: targetMime, lastModified: Date.now() });
    }
    return file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadTripDocumentDirect(params: {
  tripId: string;
  file: File;
  category: string;
  callerEmail: string;
  callerName: string;
  callerRole: string;
}): Promise<{ document?: { file_name?: string }; message: string }> {
  const preparedFile = await compressImageIfNeeded(params.file);

  if (preparedFile.size > MAX_TRIP_DOCUMENT_BYTES) {
    const sizeMb = (preparedFile.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `File is ${sizeMb} MB, which exceeds the 10 MB limit. Please compress or split the file before uploading.`
    );
  }

  // 1. Request short-lived Supabase Storage signed upload URL (bypasses Vercel's 4.5 MB body limit)
  const signRes = await fetch(
    `/api/portal/crm/trips/${encodeURIComponent(params.tripId)}/documents/upload-url`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-staff-email": params.callerEmail,
        "x-staff-role": params.callerRole,
      },
      body: JSON.stringify({
        fileName: preparedFile.name,
        fileSize: preparedFile.size,
        mimeType: preparedFile.type || "application/octet-stream",
        category: params.category,
      }),
    }
  );
  const signJson = await parseJsonSafe(signRes);
  if (!signRes.ok || !signJson.ok || typeof signJson.signedUploadUrl !== "string") {
    throw new Error(
      (typeof signJson.message === "string" && signJson.message) ||
        "Could not prepare secure storage upload."
    );
  }

  // 2. Upload file bytes directly to Supabase Storage
  const putRes = await fetch(signJson.signedUploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": preparedFile.type || "application/octet-stream",
    },
    body: preparedFile,
  });
  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => "");
    throw new Error(`Storage upload failed (${putRes.status})${errText ? `: ${errText.slice(0, 120)}` : ""}`);
  }

  // 3. Record document metadata in workspace_trip_documents & sync readiness checklist
  const commitRes = await fetch(
    `/api/portal/crm/trips/${encodeURIComponent(params.tripId)}/documents`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-staff-email": params.callerEmail,
        "x-staff-role": params.callerRole,
      },
      body: JSON.stringify({
        storagePath: signJson.storagePath,
        fileName: preparedFile.name,
        mimeType: preparedFile.type || "application/octet-stream",
        fileSize: preparedFile.size,
        category: params.category,
        callerEmail: params.callerEmail,
        callerName: params.callerName,
        callerRole: params.callerRole,
      }),
    }
  );
  const commitJson = await parseJsonSafe(commitRes);
  if (!commitRes.ok || !commitJson.ok) {
    throw new Error(
      (typeof commitJson.message === "string" && commitJson.message) ||
        "Uploaded file, but failed to save document metadata."
    );
  }

  return {
    document: commitJson.document as { file_name?: string } | undefined,
    message:
      (typeof commitJson.message === "string" && commitJson.message) ||
      `Uploaded ${preparedFile.name} to ${params.category}.`,
  };
}
