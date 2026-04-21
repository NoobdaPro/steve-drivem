import { getAppEnv } from "@/lib/env";
import { AppError } from "@/lib/http";
import type { DriveFileRecord } from "@/types/drive";

type GoogleDrivePermission = {
  id?: string;
  type?: string;
  role?: string;
};

type GoogleDriveFile = {
  id?: string;
  name?: string;
  mimeType?: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  parents?: string[];
  permissions?: GoogleDrivePermission[];
};

type GoogleDriveListResponse = {
  files?: GoogleDriveFile[];
  nextPageToken?: string;
};

const GOOGLE_API_ORIGIN = "https://www.googleapis.com";
const DRIVE_FILE_FIELDS =
  "id,name,mimeType,size,modifiedTime,webViewLink,webContentLink,parents,permissions(id,type,role)";

function buildGoogleUrl(
  path: string,
  query?: Record<string, string | undefined>,
) {
  const url = new URL(path, GOOGLE_API_ORIGIN);

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) {
      url.searchParams.set(key, value);
    }
  }

  return url;
}

function defaultShareLink(fileId: string) {
  return `https://drive.google.com/file/d/${fileId}/view?usp=sharing`;
}

function mapDriveFile(file: GoogleDriveFile): DriveFileRecord {
  if (!file.id || !file.name || !file.mimeType) {
    throw new AppError(502, "Google Drive returned incomplete file metadata.");
  }

  const isPublic = (file.permissions ?? []).some(
    (permission) =>
      permission.type === "anyone" && permission.role === "reader",
  );

  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    size: file.size ?? null,
    modifiedTime: file.modifiedTime ?? null,
    webViewLink: file.webViewLink ?? null,
    webContentLink: file.webContentLink ?? null,
    shareLink: isPublic
      ? (file.webViewLink ?? defaultShareLink(file.id))
      : null,
    isPublic,
  };
}

async function driveRequest(
  accessToken: string,
  input: URL,
  init?: RequestInit,
) {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("Accept", "application/json");

  const response = await fetch(input, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Google Drive request failed with status ${response.status}.`;

    try {
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      message = payload.error?.message ?? message;
    } catch {
      // Ignore JSON parse errors and keep the default message.
    }

    throw new AppError(response.status, message);
  }

  return response;
}

async function driveJson<T>(
  accessToken: string,
  input: URL,
  init?: RequestInit,
) {
  const response = await driveRequest(accessToken, input, init);

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

async function getManagedFileResource(accessToken: string, fileId: string) {
  const env = getAppEnv();
  const file = await driveJson<GoogleDriveFile>(
    accessToken,
    buildGoogleUrl(`/drive/v3/files/${encodeURIComponent(fileId)}`, {
      fields: DRIVE_FILE_FIELDS,
    }),
  );

  if (!file.parents?.includes(env.googleDriveFolderId)) {
    throw new AppError(404, "File not found in the managed Drive folder.");
  }

  return file;
}

function normalizeFileName(fileName: string) {
  const cleaned = fileName.replace(/[\r\n]+/g, " ").trim();
  return cleaned || "untitled-upload";
}

export async function listManagedFiles(accessToken: string) {
  const env = getAppEnv();
  const files: DriveFileRecord[] = [];
  let pageToken: string | undefined;

  do {
    const response = await driveJson<GoogleDriveListResponse>(
      accessToken,
      buildGoogleUrl("/drive/v3/files", {
        q: `'${env.googleDriveFolderId}' in parents and trashed = false`,
        fields: `files(${DRIVE_FILE_FIELDS}),nextPageToken`,
        orderBy: "modifiedTime desc",
        pageSize: "100",
        pageToken,
      }),
    );

    for (const file of response.files ?? []) {
      files.push(mapDriveFile(file));
    }

    pageToken = response.nextPageToken;
  } while (pageToken);

  return files;
}

export async function getManagedFile(accessToken: string, fileId: string) {
  const file = await getManagedFileResource(accessToken, fileId);
  return mapDriveFile(file);
}

export async function createPublicShare(accessToken: string, fileId: string) {
  const existingFile = await getManagedFileResource(accessToken, fileId);
  const alreadyPublic = (existingFile.permissions ?? []).some(
    (permission) =>
      permission.type === "anyone" && permission.role === "reader",
  );

  if (!alreadyPublic) {
    await driveJson(
      accessToken,
      buildGoogleUrl(
        `/drive/v3/files/${encodeURIComponent(fileId)}/permissions`,
        { fields: "id" },
      ),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify({
          role: "reader",
          type: "anyone",
        }),
      },
    );
  }

  return getManagedFile(accessToken, fileId);
}

export async function revokePublicShare(accessToken: string, fileId: string) {
  const file = await getManagedFileResource(accessToken, fileId);
  const publicPermissions = (file.permissions ?? []).filter(
    (permission) => permission.type === "anyone" && permission.id,
  );

  for (const permission of publicPermissions) {
    await driveRequest(
      accessToken,
      buildGoogleUrl(
        `/drive/v3/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(permission.id!)}`,
      ),
      {
        method: "DELETE",
      },
    );
  }

  return getManagedFile(accessToken, fileId);
}

export async function trashManagedFile(accessToken: string, fileId: string) {
  await getManagedFileResource(accessToken, fileId);

  await driveJson(
    accessToken,
    buildGoogleUrl(`/drive/v3/files/${encodeURIComponent(fileId)}`, {
      fields: "id",
    }),
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        trashed: true,
      }),
    },
  );
}

export async function createResumableUploadSession(
  accessToken: string,
  input: {
    fileName: string;
    mimeType: string;
    fileSize: number;
  },
) {
  const env = getAppEnv();
  const response = await driveRequest(
    accessToken,
    buildGoogleUrl("/upload/drive/v3/files", {
      uploadType: "resumable",
      fields: DRIVE_FILE_FIELDS,
    }),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type":
          input.mimeType || "application/octet-stream",
        "X-Upload-Content-Length": String(input.fileSize),
      },
      body: JSON.stringify({
        name: normalizeFileName(input.fileName),
        parents: [env.googleDriveFolderId],
      }),
    },
  );

  const uploadUrl = response.headers.get("location");

  if (!uploadUrl) {
    throw new AppError(
      502,
      "Google Drive did not return a resumable upload URL.",
    );
  }

  return uploadUrl;
}
