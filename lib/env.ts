function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getAppEnv() {
  return {
    nextAuthSecret: getRequiredEnv("NEXTAUTH_SECRET"),
    googleClientId: getRequiredEnv("GOOGLE_CLIENT_ID"),
    googleClientSecret: getRequiredEnv("GOOGLE_CLIENT_SECRET"),
    googleAdminEmail: getRequiredEnv("GOOGLE_ADMIN_EMAIL"),
    googleDriveFolderId: getRequiredEnv("GOOGLE_DRIVE_FOLDER_ID"),
  };
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }

  return normalizeEmail(email) === normalizeEmail(getAppEnv().googleAdminEmail);
}
