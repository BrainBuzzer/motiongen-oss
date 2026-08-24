const utf8 = new TextEncoder();

export interface ZipEntryInput {
  name: string;
  data: string | Uint8Array | ArrayBuffer;
  modifiedAt?: Date;
}

interface PreparedZipEntry {
  name: Uint8Array;
  data: Uint8Array;
  crc: number;
  dosTime: number;
  dosDate: number;
  offset: number;
}

class ByteWriter {
  private readonly chunks: Uint8Array[] = [];
  length = 0;

  push(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.length += bytes.byteLength;
  }

  u16(value: number): void {
    const bytes = new Uint8Array(2);
    new DataView(bytes.buffer).setUint16(0, value & 0xffff, true);
    this.push(bytes);
  }

  u32(value: number): void {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
    this.push(bytes);
  }

  finish(): Uint8Array {
    const output = new Uint8Array(this.length);
    let offset = 0;
    for (const chunk of this.chunks) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return output;
  }
}

const crcTable = new Uint32Array(256);
for (let index = 0; index < crcTable.length; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  crcTable[index] = value >>> 0;
}

export function crc32(input: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of input) crc = (crc >>> 8) ^ (crcTable[(crc ^ byte) & 0xff] ?? 0);
  return (crc ^ 0xffffffff) >>> 0;
}

export function toBytes(input: string | Uint8Array | ArrayBuffer): Uint8Array {
  if (typeof input === "string") return utf8.encode(input);
  if (input instanceof Uint8Array) return input;
  return new Uint8Array(input);
}

/** Copies bytes into an ArrayBuffer-backed view accepted by strict DOM Blob typings. */
export function bytesToArrayBuffer(input: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  return copy.buffer;
}

export function normalizeZipPath(input: string): string {
  if (input.includes("\0")) throw new Error("ZIP entry names cannot contain NUL characters.");
  const segments = input.replaceAll("\\", "/").split("/").filter((segment) => segment !== "" && segment !== ".");
  if (segments.length === 0 || segments.some((segment) => segment === "..")) {
    throw new Error(`Unsafe ZIP entry path: ${input || "(empty)"}`);
  }
  return segments.join("/");
}

function zipDateTime(value: Date): { date: number; time: number } {
  const valid = Number.isFinite(value.getTime()) ? value : new Date("2000-01-01T00:00:00Z");
  const year = Math.min(2107, Math.max(1980, valid.getUTCFullYear()));
  const month = Math.min(12, Math.max(1, valid.getUTCMonth() + 1));
  const day = Math.min(31, Math.max(1, valid.getUTCDate()));
  const hours = Math.min(23, Math.max(0, valid.getUTCHours()));
  const minutes = Math.min(59, Math.max(0, valid.getUTCMinutes()));
  const seconds = Math.min(59, Math.max(0, valid.getUTCSeconds()));
  return {
    date: ((year - 1980) << 9) | (month << 5) | day,
    time: (hours << 11) | (minutes << 5) | Math.floor(seconds / 2),
  };
}

/**
 * Creates a standards-compliant ZIP using the STORE method. STORE is intentionally
 * used here: OOXML readers support it, it is deterministic, and it avoids shipping a
 * compression dependency to the browser and Electron renderer.
 */
export function createStoredZip(entries: readonly ZipEntryInput[]): Uint8Array {
  if (entries.length > 0xffff) throw new Error("ZIP64 is not supported; the archive has too many entries.");
  const seen = new Set<string>();
  const prepared: PreparedZipEntry[] = entries.map((entry) => {
    const path = normalizeZipPath(entry.name);
    if (seen.has(path)) throw new Error(`Duplicate ZIP entry: ${path}`);
    seen.add(path);
    const name = utf8.encode(path);
    const data = toBytes(entry.data);
    if (name.byteLength > 0xffff) throw new Error(`ZIP entry name is too long: ${path}`);
    if (data.byteLength > 0xffffffff) throw new Error(`ZIP entry is too large without ZIP64: ${path}`);
    const timestamp = zipDateTime(entry.modifiedAt ?? new Date("2000-01-01T00:00:00Z"));
    return { name, data, crc: crc32(data), dosTime: timestamp.time, dosDate: timestamp.date, offset: 0 };
  });

  const output = new ByteWriter();
  for (const entry of prepared) {
    entry.offset = output.length;
    output.u32(0x04034b50);
    output.u16(20);
    output.u16(0x0800);
    output.u16(0);
    output.u16(entry.dosTime);
    output.u16(entry.dosDate);
    output.u32(entry.crc);
    output.u32(entry.data.byteLength);
    output.u32(entry.data.byteLength);
    output.u16(entry.name.byteLength);
    output.u16(0);
    output.push(entry.name);
    output.push(entry.data);
  }

  const centralDirectoryOffset = output.length;
  for (const entry of prepared) {
    output.u32(0x02014b50);
    output.u16(20);
    output.u16(20);
    output.u16(0x0800);
    output.u16(0);
    output.u16(entry.dosTime);
    output.u16(entry.dosDate);
    output.u32(entry.crc);
    output.u32(entry.data.byteLength);
    output.u32(entry.data.byteLength);
    output.u16(entry.name.byteLength);
    output.u16(0);
    output.u16(0);
    output.u16(0);
    output.u16(0);
    output.u32(0);
    output.u32(entry.offset);
    output.push(entry.name);
  }
  const centralDirectorySize = output.length - centralDirectoryOffset;
  if (output.length > 0xffffffff) throw new Error("ZIP64 is not supported; the archive is too large.");

  output.u32(0x06054b50);
  output.u16(0);
  output.u16(0);
  output.u16(prepared.length);
  output.u16(prepared.length);
  output.u32(centralDirectorySize);
  output.u32(centralDirectoryOffset);
  output.u16(0);
  return output.finish();
}

export function zipBlob(entries: readonly ZipEntryInput[]): Blob {
  return new Blob([bytesToArrayBuffer(createStoredZip(entries))], { type: "application/zip" });
}
