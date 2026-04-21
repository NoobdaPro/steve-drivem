"use client";

import { useEffect, useState } from "react";

import { SignOutButton } from "@/components/sign-out-button";
import type {
  DriveFileRecord,
  FileResponse,
  FilesResponse,
  SuccessResponse,
  UploadSessionResponse,
} from "@/types/drive";

const CHUNK_SIZE = 8 * 1024 * 1024;

function formatBytes(value: string | null) {
  if (!value) {
    return "Unknown size";
  }

  const bytes = Number(value);

  if (!Number.isFinite(bytes)) {
    return value;
  }

  if (bytes === 0) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const amount = bytes / 1024 ** exponent;

  return `${amount.toFixed(amount >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

function formatDate(value: string | null) {
  if (!value) {
    return "Unknown date";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getFileBadge(file: DriveFileRecord) {
  const parts = file.name.split(".");
  const extension = parts.length > 1 ? parts.pop() : null;

  if (extension) {
    return extension.toUpperCase().slice(0, 8);
  }

  const mimeFragment = file.mimeType.split("/")[1];
  return mimeFragment ? mimeFragment.toUpperCase().slice(0, 8) : "FILE";
}

function wait(milliseconds: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

async function copyToClipboard(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

async function readErrorMessage(response: Response) {
  const text = await response.text();

  try {
    const payload = JSON.parse(text) as { error?: string };
    return payload.error ?? `Request failed with status ${response.status}.`;
  } catch {
    return text || `Request failed with status ${response.status}.`;
  }
}

async function apiRequest<T>(input: RequestInfo | URL, init?: RequestInit) {
  const headers = new Headers(init?.headers);

  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(input, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  return (await response.json()) as T;
}

function nextOffsetFromRangeHeader(
  rangeHeader: string | null,
  fallback: number,
) {
  if (!rangeHeader) {
    return fallback;
  }

  const match = /bytes=0-(\d+)/i.exec(rangeHeader);

  if (!match) {
    return fallback;
  }

  const parsed = Number(match[1]);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return parsed + 1;
}

async function putChunkWithRetry(
  uploadUrl: string,
  chunk: Blob,
  contentRange: string,
) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Range": contentRange,
      },
      body: chunk,
    });

    if (response.ok || response.status === 308) {
      return response;
    }

    if ([500, 502, 503, 504].includes(response.status) && attempt < 2) {
      await wait((attempt + 1) * 900);
      continue;
    }

    throw new Error(await readErrorMessage(response));
  }

  throw new Error("Upload failed after multiple retries.");
}

async function uploadFileResumable(options: {
  file: File;
  uploadUrl: string;
  onProgress: (progress: number) => void;
}) {
  const { file, uploadUrl, onProgress } = options;

  if (file.size === 0) {
    const response = await fetch(uploadUrl, {
      method: "PUT",
      body: new Blob([]),
    });

    if (!response.ok) {
      throw new Error(await readErrorMessage(response));
    }

    onProgress(100);
    return;
  }

  let offset = 0;
  onProgress(0);

  while (offset < file.size) {
    const end = Math.min(offset + CHUNK_SIZE, file.size);
    const chunk = file.slice(offset, end);
    const response = await putChunkWithRetry(
      uploadUrl,
      chunk,
      `bytes ${offset}-${end - 1}/${file.size}`,
    );

    if (response.status === 308) {
      offset = nextOffsetFromRangeHeader(response.headers.get("Range"), end);
      onProgress(Math.max(1, Math.min(99, Math.round((offset / file.size) * 100))));
      continue;
    }

    offset = file.size;
    onProgress(100);
    return;
  }
}

export function DashboardClient({
  adminEmail,
  adminName,
}: {
  adminEmail: string;
  adminName: string | null;
}) {
  const [files, setFiles] = useState<DriveFileRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [busyFileIds, setBusyFileIds] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const totalFiles = files.length;
  const publicFiles = files.filter((file) => file.isPublic).length;
  const displayName =
    adminName?.trim() || adminEmail.split("@")[0] || "Admin";

  useEffect(() => {
    void loadFiles(true);
  }, []);

  async function loadFiles(showInitialSpinner: boolean) {
    if (showInitialSpinner) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }

    setError(null);

    try {
      const response = await apiRequest<FilesResponse>("/api/files");
      setFiles(response.files);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load files.",
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }

  function clearSelectedFile() {
    setSelectedFile(null);
    setFileInputKey((current) => current + 1);
  }

  function replaceFile(updatedFile: DriveFileRecord) {
    setFiles((currentFiles) =>
      currentFiles.map((file) => (file.id === updatedFile.id ? updatedFile : file)),
    );
  }

  function setFileBusy(fileId: string, action: string | null) {
    setBusyFileIds((current) => {
      if (!action) {
        const next = { ...current };
        delete next[fileId];
        return next;
      }

      return {
        ...current,
        [fileId]: action,
      };
    });
  }

  async function handleUpload() {
    if (!selectedFile) {
      setError("Choose a file before uploading.");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    setError(null);
    setNotice(null);

    try {
      const session = await apiRequest<UploadSessionResponse>(
        "/api/files/upload-session",
        {
          method: "POST",
          body: JSON.stringify({
            fileName: selectedFile.name,
            mimeType: selectedFile.type || "application/octet-stream",
            fileSize: selectedFile.size,
          }),
        },
      );

      await uploadFileResumable({
        file: selectedFile,
        uploadUrl: session.uploadUrl,
        onProgress: setUploadProgress,
      });

      setNotice(`Uploaded ${selectedFile.name} to Google Drive.`);
      clearSelectedFile();
      await loadFiles(false);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Upload failed.",
      );
    } finally {
      setIsUploading(false);
    }
  }

  async function handleCreateLink(file: DriveFileRecord) {
    setFileBusy(file.id, "share");
    setError(null);
    setNotice(null);

    try {
      const response = await apiRequest<FileResponse>(
        `/api/files/${encodeURIComponent(file.id)}/share`,
        { method: "POST" },
      );

      replaceFile(response.file);
      setNotice(`Public link enabled for ${file.name}.`);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to create a public link.",
      );
    } finally {
      setFileBusy(file.id, null);
    }
  }

  async function handleResetSharing(file: DriveFileRecord) {
    setFileBusy(file.id, "revoke");
    setError(null);
    setNotice(null);

    try {
      const response = await apiRequest<FileResponse>(
        `/api/files/${encodeURIComponent(file.id)}/share`,
        { method: "DELETE" },
      );

      replaceFile(response.file);
      setNotice(`Public link disabled for ${file.name}.`);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to reset file sharing.",
      );
    } finally {
      setFileBusy(file.id, null);
    }
  }

  async function handleCopyLink(file: DriveFileRecord) {
    if (!file.shareLink) {
      return;
    }

    setError(null);

    try {
      await copyToClipboard(file.shareLink);
      setNotice(`Copied share link for ${file.name}.`);
    } catch {
      setError(
        "Clipboard access is not available in this browser. Open the link and copy it manually.",
      );
    }
  }

  async function handleTrashFile(file: DriveFileRecord) {
    const confirmed = window.confirm(
      `Move "${file.name}" to Drive trash? The public link will stop working.`,
    );

    if (!confirmed) {
      return;
    }

    setFileBusy(file.id, "trash");
    setError(null);
    setNotice(null);

    try {
      await apiRequest<SuccessResponse>(`/api/files/${encodeURIComponent(file.id)}`, {
        method: "DELETE",
      });

      setFiles((currentFiles) =>
        currentFiles.filter((currentFile) => currentFile.id !== file.id),
      );
      setNotice(`Moved ${file.name} to Drive trash.`);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to trash the file.",
      );
    } finally {
      setFileBusy(file.id, null);
    }
  }

  return (
    <div className="dashboard">
      <section className="dashboard-hero panel">
        <div>
          <p className="eyebrow">Drive Harbor</p>
          <h1>Welcome back, {displayName}.</h1>
          <p className="lede">
            Manage a single Google Drive folder, publish reader links when you
            need them, and keep uploads Vercel-safe by sending file bytes
            straight to Google.
          </p>
          <p className="helper-text mono">{adminEmail}</p>
        </div>

        <div className="hero-toolbar">
          <div className="status-stack">
            <span className="status-pill">Folder-scoped</span>
            <span className="status-pill">Serverless-safe uploads</span>
          </div>
          <SignOutButton />
        </div>
      </section>

      <section className="stats-row">
        <article className="stat-card panel">
          <span>Total files</span>
          <strong>{totalFiles}</strong>
        </article>
        <article className="stat-card panel">
          <span>Public links enabled</span>
          <strong>{publicFiles}</strong>
        </article>
        <article className="stat-card panel">
          <span>Delete behavior</span>
          <strong>Move to trash</strong>
        </article>
      </section>

      <section className="panel upload-panel">
        <div className="section-header">
          <div>
            <h2>Upload a file</h2>
            <p>
              Files are created inside the configured Drive folder using a
              resumable upload session.
            </p>
          </div>
        </div>

        <div className="upload-layout">
          <label className="file-picker">
            <input
              key={fileInputKey}
              type="file"
              onChange={(event) =>
                setSelectedFile(event.target.files?.[0] ?? null)
              }
              disabled={isUploading}
            />
            <span className="file-picker-label">
              {selectedFile ? selectedFile.name : "Choose a file"}
            </span>
            <span className="file-picker-help">
              {selectedFile
                ? `${formatBytes(String(selectedFile.size))} · ${selectedFile.type || "Unknown type"}`
                : "Any file type. The browser uploads directly to Google Drive after the app creates the session."}
            </span>
          </label>

          <div className="upload-actions">
            <button
              type="button"
              className="button-primary"
              onClick={handleUpload}
              disabled={isUploading || !selectedFile}
            >
              {isUploading ? `Uploading ${uploadProgress}%` : "Upload to Drive"}
            </button>

            <button
              type="button"
              className="button-ghost"
              onClick={clearSelectedFile}
              disabled={isUploading || !selectedFile}
            >
              Clear
            </button>
          </div>
        </div>

        {isUploading ? (
          <div className="progress-block" aria-live="polite">
            <div className="progress-track">
              <span
                className="progress-bar"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
            <span className="helper-text">{uploadProgress}% uploaded</span>
          </div>
        ) : null}
      </section>

      <section className="panel">
        <div className="section-header">
          <div>
            <h2>Files</h2>
            <p>
              Every action below is restricted to files inside the configured
              Drive folder.
            </p>
          </div>

          <button
            type="button"
            className="button-secondary"
            onClick={() => void loadFiles(false)}
            disabled={isRefreshing}
          >
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {error ? (
          <p className="banner banner-error" aria-live="polite">
            {error}
          </p>
        ) : null}

        {notice ? (
          <p className="banner banner-success" aria-live="polite">
            {notice}
          </p>
        ) : null}

        {isLoading ? (
          <div className="empty-state">
            <h3>Loading files...</h3>
            <p>The dashboard is fetching the latest view of your Drive folder.</p>
          </div>
        ) : files.length === 0 ? (
          <div className="empty-state">
            <h3>No files yet</h3>
            <p>
              Upload your first file above. It will appear here as soon as the
              resumable upload finishes.
            </p>
          </div>
        ) : (
          <div className="file-grid">
            {files.map((file) => {
              const busyAction = busyFileIds[file.id];
              const isBusy = Boolean(busyAction);

              return (
                <article className="file-card" key={file.id}>
                  <div className="file-card-top">
                    <span className="file-type-pill">{getFileBadge(file)}</span>
                    <span
                      className={`share-state ${file.isPublic ? "share-public" : "share-private"}`}
                    >
                      {file.isPublic ? "Public link on" : "Private"}
                    </span>
                  </div>

                  <div className="file-copy">
                    <h3>{file.name}</h3>
                    <p className="file-meta">
                      {formatBytes(file.size)} · {formatDate(file.modifiedTime)}
                    </p>
                    <p className="file-meta mono">ID {file.id}</p>
                  </div>

                  <div className="link-box">
                    <span className="link-label">Share link</span>
                    <span className="link-value">
                      {file.shareLink ??
                        "Link disabled. Enable public sharing to let friends open and download the file."}
                    </span>
                  </div>

                  <div className="file-actions">
                    {file.isPublic ? (
                      <button
                        type="button"
                        className="button-secondary"
                        onClick={() => void handleResetSharing(file)}
                        disabled={isBusy}
                      >
                        {busyAction === "revoke"
                          ? "Resetting..."
                          : "Reset sharing"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="button-primary"
                        onClick={() => void handleCreateLink(file)}
                        disabled={isBusy}
                      >
                        {busyAction === "share" ? "Creating..." : "Create link"}
                      </button>
                    )}

                    <button
                      type="button"
                      className="button-ghost"
                      onClick={() => void handleCopyLink(file)}
                      disabled={isBusy || !file.shareLink}
                    >
                      Copy link
                    </button>

                    <a
                      className={`button-ghost button-link ${!file.shareLink || isBusy ? "is-disabled" : ""}`}
                      href={file.shareLink ?? "#"}
                      target="_blank"
                      rel="noreferrer"
                      aria-disabled={!file.shareLink || isBusy}
                      onClick={(event) => {
                        if (!file.shareLink || isBusy) {
                          event.preventDefault();
                        }
                      }}
                    >
                      Open
                    </a>

                    <button
                      type="button"
                      className="button-danger"
                      onClick={() => void handleTrashFile(file)}
                      disabled={isBusy}
                    >
                      {busyAction === "trash" ? "Trashing..." : "Trash file"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
