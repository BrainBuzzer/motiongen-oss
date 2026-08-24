import path from "node:path";

export const MAX_PROJECT_BYTES = 20 * 1024 * 1024;
export const MAX_EXPORT_BYTES = 100 * 1024 * 1024;

interface FileSpec {
  readonly label: string;
  readonly extensions: readonly string[];
  readonly binary?: boolean;
}

export const PROJECT_FILE_SPEC: FileSpec = {
  label: "LinkageLab project",
  extensions: ["json", "linkage", "linkagelab", "motiongen"],
};

const EXPORT_FILE_SPECS: Readonly<Record<string, FileSpec>> = {
  "application/json": {
    label: "JSON",
    extensions: ["json"],
  },
  "application/pdf": {
    label: "PDF",
    extensions: ["pdf"],
    binary: true,
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    label: "Excel workbook",
    extensions: ["xlsx"],
    binary: true,
  },
  "application/zip": {
    label: "ZIP archive",
    extensions: ["zip"],
    binary: true,
  },
  "image/gif": {
    label: "GIF image",
    extensions: ["gif"],
    binary: true,
  },
  "image/png": {
    label: "PNG image",
    extensions: ["png"],
    binary: true,
  },
  "image/svg+xml": {
    label: "SVG image",
    extensions: ["svg"],
  },
  "model/obj": {
    label: "Wavefront OBJ",
    extensions: ["obj"],
  },
  "model/stl": {
    label: "STL model",
    extensions: ["stl"],
  },
  "text/csv": {
    label: "CSV",
    extensions: ["csv"],
  },
  "text/plain": {
    label: "Text",
    extensions: ["txt"],
  },
  "video/mp4": {
    label: "MP4 video",
    extensions: ["mp4"],
    binary: true,
  },
  "video/webm": {
    label: "WebM video",
    extensions: ["webm"],
    binary: true,
  },
};

export function getExportFileSpec(mimeType: string): FileSpec | null {
  const normalizedMime = mimeType.trim().toLowerCase().split(";", 1)[0];
  if (!normalizedMime) {
    return null;
  }

  return EXPORT_FILE_SPECS[normalizedMime] ?? null;
}

export function sanitizeSuggestedName(
  value: string,
  fallback: string,
  allowedExtensions: readonly string[],
): string {
  const leafName = value.split(/[\\/]/).at(-1) ?? "";
  const cleaned = leafName
    .normalize("NFKC")
    .replace(/[\u0000-\u001f<>:"/\\|?*\u007f]/g, "-")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 120);
  const usableName = cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : fallback;
  const extension = path.extname(usableName).slice(1).toLowerCase();

  if (allowedExtensions.includes(extension)) {
    return usableName;
  }

  return `${usableName}.${allowedExtensions[0] ?? "txt"}`;
}

export function utf8Size(value: string): number {
  return Buffer.byteLength(value, "utf8");
}

export function decodeExportContent(content: string, mimeType: string): Buffer | null {
  const spec = getExportFileSpec(mimeType);
  if (!spec) {
    return null;
  }

  if (!spec.binary) {
    return Buffer.from(content, "utf8");
  }

  const match = /^data:([^;,]+)(?:;charset=[^;,]+)?;base64,([a-z\d+/=\s]+)$/i.exec(content);
  if (!match) {
    return null;
  }

  const encodedMime = match[1]?.toLowerCase();
  const normalizedMime = mimeType.trim().toLowerCase().split(";", 1)[0];
  const payload = match[2]?.replace(/\s/g, "") ?? "";
  if (encodedMime !== normalizedMime || !/^(?:[a-z\d+/]{4})*(?:[a-z\d+/]{2}==|[a-z\d+/]{3}=)?$/i.test(payload)) {
    return null;
  }

  return Buffer.from(payload, "base64");
}
