import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { requireAdminDriveAccess } from "@/lib/admin-auth";
import { createPublicShare, revokePublicShare } from "@/lib/drive";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    fileId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { fileId } = await context.params;
    const { accessToken } = await requireAdminDriveAccess(request);
    const file = await createPublicShare(accessToken, fileId);

    return NextResponse.json({ file });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { fileId } = await context.params;
    const { accessToken } = await requireAdminDriveAccess(request);
    const file = await revokePublicShare(accessToken, fileId);

    return NextResponse.json({ file });
  } catch (error) {
    return toErrorResponse(error);
  }
}
