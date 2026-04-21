import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { requireAdminDriveAccess } from "@/lib/admin-auth";
import { trashManagedFile } from "@/lib/drive";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    fileId: string;
  }>;
};

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { fileId } = await context.params;
    const { accessToken } = await requireAdminDriveAccess(request);

    await trashManagedFile(accessToken, fileId);

    return NextResponse.json({ success: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
