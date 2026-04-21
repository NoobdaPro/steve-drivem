export type DriveFileRecord = {
  id: string;
  name: string;
  mimeType: string;
  size: string | null;
  modifiedTime: string | null;
  webViewLink: string | null;
  webContentLink: string | null;
  shareLink: string | null;
  isPublic: boolean;
};

export type FilesResponse = {
  files: DriveFileRecord[];
};

export type FileResponse = {
  file: DriveFileRecord;
};

export type UploadSessionResponse = {
  uploadUrl: string;
};

export type SuccessResponse = {
  success: true;
};
