import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

import { getAppEnv, isAdminEmail } from "@/lib/env";
import { AppError } from "@/lib/http";

type AdminJwt = {
  email?: string | null;
  accessToken?: string | null;
  accessTokenExpires?: number | null;
  refreshToken?: string | null;
};

type RefreshTokenResponse = {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

async function refreshGoogleAccessToken(refreshToken: string) {
  const env = getAppEnv();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  const payload = (await response.json()) as RefreshTokenResponse;

  if (!response.ok || !payload.access_token || !payload.expires_in) {
    throw new AppError(
      401,
      payload.error_description ??
        "Unable to refresh Google Drive access. Sign out and sign in again.",
    );
  }

  return {
    accessToken: payload.access_token,
    expiresAt: Date.now() + payload.expires_in * 1000,
  };
}

export async function requireAdminDriveAccess(request: NextRequest) {
  const env = getAppEnv();
  const token = (await getToken({
    req: request,
    secret: env.nextAuthSecret,
  })) as AdminJwt | null;

  if (!token?.email || !isAdminEmail(token.email)) {
    throw new AppError(
      401,
      "You must be signed in as the configured admin account.",
    );
  }

  const accessToken = token.accessToken ?? undefined;
  const accessTokenExpires = token.accessTokenExpires ?? 0;
  const refreshToken = token.refreshToken ?? undefined;
  const expiresSoon = Date.now() >= accessTokenExpires - 60_000;

  if (accessToken && !expiresSoon) {
    return {
      accessToken,
      email: token.email,
    };
  }

  if (!refreshToken) {
    throw new AppError(
      401,
      "Google Drive access is not available. Sign out and sign in again.",
    );
  }

  const refreshed = await refreshGoogleAccessToken(refreshToken);

  return {
    accessToken: refreshed.accessToken,
    email: token.email,
    accessTokenExpires: refreshed.expiresAt,
  };
}
