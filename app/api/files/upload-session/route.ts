import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { requireAdminDriveAccess } from "@/lib/admin-auth";
import { createResumableUploadSession } from "@/lib/drive";
import { AppError, toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";

function validateUploadPayload(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    throw new AppError(400, "Invalid upload request.");
  }

  const { fileName, mimeType, fileSize } = payload as {
    fileName?: unknown;
    mimeType?: unknown;
    fileSize?: unknown;
  };

  if (typeof fileName !== "string" || !fileName.trim()) {
    throw new AppError(400, "A file name is required.");
  }

  if (
    typeof fileSize !== "number" ||
    !Number.isSafeInteger(fileSize) ||
    fileSize < 0
  ) {
    throw new AppError(400, "A valid file size is required.");
  }

  return {
    fileName: fileName.trim(),
    mimeType:
      typeof mimeType === "string" && mimeType.trim()
        ? mimeType
        : "application/octet-stream",
    fileSize,
  };
}

export async function POST(request: NextRequest) {
  try {
    let payload: unknown;

    try {
      payload = await request.json();
    } catch {
      throw new AppError(400, "Request body must be valid JSON.");
    }

    const input = validateUploadPayload(payload);
    const { accessToken } = await requireAdminDriveAccess(request);
    const uploadUrl = await createResumableUploadSession(accessToken, input);

    return NextResponse.json({ uploadUrl });
  } catch (error) {
    return toErrorResponse(error);
  }
}
