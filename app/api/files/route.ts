import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { requireAdminDriveAccess } from "@/lib/admin-auth";
import { listManagedFiles } from "@/lib/drive";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { accessToken } = await requireAdminDriveAccess(request);
    const files = await listManagedFiles(accessToken);

    return NextResponse.json({ files });
  } catch (error) {
    return toErrorResponse(error);
  }
}
