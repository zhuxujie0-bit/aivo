import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  access,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type {
  ClipRemoteUploadPart,
  ClipUploadPart,
} from "./clip-large-upload-contract";
import { CLIP_MULTIPART_PART_BYTES } from "./clip-large-upload-contract";

const INCOMPLETE_TTL_MS = 24 * 60 * 60 * 1000;
const READY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OBJECT_KEY_PATTERN = /^clip-input\/[^/]+\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/source(\.[a-z0-9]{2,5})$/i;

export class ClipVpsStorageConfigurationError extends Error {
  constructor() {
    super("clip_vps_storage_unavailable");
    this.name = "ClipVpsStorageConfigurationError";
  }
}

interface VpsUploadMetadata {
  version: 1;
  objectKey: string;
  multipartUploadId: string;
  contentType: string;
  originalName: string;
}

interface VpsObjectDescriptor {
  uploadId: string;
  extension: string;
}

function descriptor(objectKey: string): VpsObjectDescriptor {
  const match = OBJECT_KEY_PATTERN.exec(objectKey);
  if (!match) throw new Error("clip_vps_object_key_invalid");
  return { uploadId: match[1].toLowerCase(), extension: match[2].toLowerCase() };
}

function resolveRoot(rootDir?: string): string {
  const configured = rootDir ?? process.env.CLIP_VPS_UPLOAD_DIR?.trim();
  if (!configured) throw new ClipVpsStorageConfigurationError();
  return resolve(configured);
}

function incompleteDirectory(rootDir: string, objectKey: string): string {
  return join(resolveRoot(rootDir), "incomplete", descriptor(objectKey).uploadId);
}

function readyDirectory(rootDir: string, objectKey: string): string {
  return join(resolveRoot(rootDir), "ready", descriptor(objectKey).uploadId);
}

function metadataPath(directory: string): string {
  return join(directory, "metadata.json");
}

function partPath(directory: string, partNumber: number): string {
  return join(directory, `part-${String(partNumber).padStart(6, "0")}.bin`);
}

function sourcePath(directory: string, objectKey: string): string {
  return join(directory, `source${descriptor(objectKey).extension}`);
}

function canonicalEtag(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith('"') && trimmed.endsWith('"')
    ? trimmed.slice(1, -1)
    : trimmed;
}

function expectedPartBytes(expectedBytes: number, partNumber: number): number {
  const offset = (partNumber - 1) * CLIP_MULTIPART_PART_BYTES;
  const remaining = expectedBytes - offset;
  if (
    !Number.isSafeInteger(expectedBytes) ||
    expectedBytes <= 0 ||
    !Number.isSafeInteger(partNumber) ||
    partNumber < 1 ||
    remaining <= 0
  ) {
    throw new Error("clip_vps_part_invalid");
  }
  return Math.min(CLIP_MULTIPART_PART_BYTES, remaining);
}

async function writeJson(path: string, value: VpsUploadMetadata): Promise<void> {
  await writeFile(path, JSON.stringify(value), { encoding: "utf8", mode: 0o600 });
}

async function readMetadata(directory: string): Promise<VpsUploadMetadata> {
  const parsed = JSON.parse(await readFile(metadataPath(directory), "utf8")) as unknown;
  if (!parsed || typeof parsed !== "object") throw new Error("clip_vps_metadata_invalid");
  const value = parsed as Partial<VpsUploadMetadata>;
  if (
    value.version !== 1 ||
    typeof value.objectKey !== "string" ||
    typeof value.multipartUploadId !== "string" ||
    typeof value.contentType !== "string" ||
    typeof value.originalName !== "string"
  ) {
    throw new Error("clip_vps_metadata_invalid");
  }
  return value as VpsUploadMetadata;
}

async function assertSession(input: {
  directory: string;
  objectKey: string;
  multipartUploadId: string;
}): Promise<VpsUploadMetadata> {
  const metadata = await readMetadata(input.directory);
  if (
    metadata.objectKey !== input.objectKey ||
    metadata.multipartUploadId !== input.multipartUploadId
  ) {
    throw new Error("clip_vps_multipart_missing");
  }
  return metadata;
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk);
  }
  return `"${hash.digest("hex")}"`;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function contentTypeFromExtension(extension: string): string {
  if (extension === ".mov") return "video/quicktime";
  if (extension === ".webm") return "video/webm";
  if (extension === ".m4v") return "video/x-m4v";
  return "video/mp4";
}

async function readReadyContentType(
  rootDir: string,
  objectKey: string,
): Promise<string> {
  try {
    return (await readMetadata(readyDirectory(rootDir, objectKey))).contentType;
  } catch {
    return contentTypeFromExtension(descriptor(objectKey).extension);
  }
}

export function assertVpsClipStorageConfigured(): void {
  resolveRoot();
}

export function vpsClipObjectPath(input: {
  rootDir?: string;
  objectKey: string;
}): string {
  const rootDir = resolveRoot(input.rootDir);
  return sourcePath(readyDirectory(rootDir, input.objectKey), input.objectKey);
}

export async function createVpsMultipartUpload(input: {
  rootDir?: string;
  objectKey: string;
  contentType: string;
  originalName: string;
}): Promise<{ multipartUploadId: string }> {
  const rootDir = resolveRoot(input.rootDir);
  const directory = incompleteDirectory(rootDir, input.objectKey);
  await mkdir(directory, { recursive: true, mode: 0o700 });

  try {
    const existing = await readMetadata(directory);
    if (existing.objectKey === input.objectKey) {
      return { multipartUploadId: existing.multipartUploadId };
    }
  } catch {
    // A newly-created directory has no metadata. Invalid partial metadata is replaced.
  }

  const multipartUploadId = `vps:${randomUUID()}`;
  await writeJson(metadataPath(directory), {
    version: 1,
    objectKey: input.objectKey,
    multipartUploadId,
    contentType: input.contentType,
    originalName: input.originalName.slice(0, 500),
  });
  return { multipartUploadId };
}

export async function writeVpsMultipartPart(input: {
  rootDir?: string;
  objectKey: string;
  multipartUploadId: string;
  expectedBytes: number;
  partNumber: number;
  body: AsyncIterable<Uint8Array>;
}): Promise<{ bytes: number; etag: string }> {
  const rootDir = resolveRoot(input.rootDir);
  const directory = incompleteDirectory(rootDir, input.objectKey);
  await assertSession({
    directory,
    objectKey: input.objectKey,
    multipartUploadId: input.multipartUploadId,
  });

  const expectedBytes = expectedPartBytes(input.expectedBytes, input.partNumber);
  const destination = partPath(directory, input.partNumber);
  const temporary = `${destination}.${randomUUID()}.uploading`;
  const hash = createHash("sha256");
  let receivedBytes = 0;

  async function* verify(source: AsyncIterable<Uint8Array>) {
    for await (const raw of source) {
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      receivedBytes += chunk.byteLength;
      if (receivedBytes > expectedBytes) {
        throw new Error("clip_vps_part_exceeds_expected_bytes");
      }
      hash.update(chunk);
      yield chunk;
    }
    if (receivedBytes !== expectedBytes) {
      throw new Error("clip_vps_part_size_mismatch");
    }
  }

  try {
    await pipeline(
      Readable.from(verify(input.body)),
      createWriteStream(temporary, { flags: "wx", mode: 0o600 }),
    );
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
  return { bytes: receivedBytes, etag: `"${hash.digest("hex")}"` };
}

export async function listVpsMultipartParts(input: {
  rootDir?: string;
  objectKey: string;
  multipartUploadId: string;
}): Promise<ClipRemoteUploadPart[]> {
  const rootDir = resolveRoot(input.rootDir);
  const directory = incompleteDirectory(rootDir, input.objectKey);
  await assertSession({
    directory,
    objectKey: input.objectKey,
    multipartUploadId: input.multipartUploadId,
  });
  const entries = await readdir(directory, { withFileTypes: true });
  const parts = await Promise.all(
    entries.flatMap((entry) => {
      const match = /^part-(\d{6})\.bin$/.exec(entry.name);
      if (!match || !entry.isFile()) return [];
      const partNumber = Number(match[1]);
      return [
        (async (): Promise<ClipRemoteUploadPart> => {
          const path = join(directory, entry.name);
          const details = await stat(path);
          return {
            partNumber,
            size: details.size,
            etag: await sha256File(path),
          };
        })(),
      ];
    }),
  );
  return parts.sort((left, right) => left.partNumber - right.partNumber);
}

export async function headVpsClipObject(input: {
  rootDir?: string;
  objectKey: string;
}): Promise<{ bytes: number; contentType: string }> {
  const rootDir = resolveRoot(input.rootDir);
  const source = vpsClipObjectPath({ rootDir, objectKey: input.objectKey });
  const details = await stat(source);
  return {
    bytes: details.size,
    contentType: await readReadyContentType(rootDir, input.objectKey),
  };
}

export async function completeVpsMultipartUpload(input: {
  rootDir?: string;
  objectKey: string;
  multipartUploadId: string;
  parts: ClipUploadPart[];
}): Promise<{ bytes: number; contentType: string }> {
  const rootDir = resolveRoot(input.rootDir);
  const inputDirectory = incompleteDirectory(rootDir, input.objectKey);
  const outputDirectory = readyDirectory(rootDir, input.objectKey);
  const output = sourcePath(outputDirectory, input.objectKey);

  if (await exists(output)) {
    return headVpsClipObject({ rootDir, objectKey: input.objectKey });
  }
  const metadata = await assertSession({
    directory: inputDirectory,
    objectKey: input.objectKey,
    multipartUploadId: input.multipartUploadId,
  });
  await mkdir(outputDirectory, { recursive: true, mode: 0o700 });
  const temporary = `${output}.${randomUUID()}.assembling`;

  try {
    for (let index = 0; index < input.parts.length; index += 1) {
      const part = input.parts[index];
      const source = partPath(inputDirectory, part.partNumber);
      const actualEtag = await sha256File(source);
      if (canonicalEtag(actualEtag) !== canonicalEtag(part.etag)) {
        throw new Error("clip_vps_part_etag_mismatch");
      }
      await pipeline(
        createReadStream(source),
        createWriteStream(temporary, {
          flags: index === 0 ? "wx" : "a",
          mode: 0o600,
        }),
      );
    }
    await rename(temporary, output);
    await writeJson(metadataPath(outputDirectory), metadata);
    await rm(inputDirectory, { recursive: true, force: true });
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
  return headVpsClipObject({ rootDir, objectKey: input.objectKey });
}

export async function abortVpsMultipartUpload(input: {
  rootDir?: string;
  objectKey: string;
  multipartUploadId: string;
}): Promise<void> {
  const rootDir = resolveRoot(input.rootDir);
  const directory = incompleteDirectory(rootDir, input.objectKey);
  await assertSession({
    directory,
    objectKey: input.objectKey,
    multipartUploadId: input.multipartUploadId,
  });
  await rm(directory, { recursive: true, force: true });
}

export async function deleteVpsClipObject(input: {
  rootDir?: string;
  objectKey: string;
}): Promise<void> {
  const rootDir = resolveRoot(input.rootDir);
  await rm(readyDirectory(rootDir, input.objectKey), { recursive: true, force: true });
}

export async function downloadVpsClipObjectToTemp(input: {
  rootDir?: string;
  objectKey: string;
  expectedBytes: number;
  destination: string;
  onProgress: (receivedBytes: number) => Promise<void>;
}): Promise<void> {
  const rootDir = resolveRoot(input.rootDir);
  const source = vpsClipObjectPath({ rootDir, objectKey: input.objectKey });
  let receivedBytes = 0;
  async function* count(sourceStream: AsyncIterable<Uint8Array>) {
    for await (const raw of sourceStream) {
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      receivedBytes += chunk.byteLength;
      if (receivedBytes > input.expectedBytes) {
        throw new Error("clip_vps_input_exceeds_expected_bytes");
      }
      await input.onProgress(receivedBytes);
      yield chunk;
    }
  }
  await pipeline(
    Readable.from(count(createReadStream(source))),
    createWriteStream(input.destination, { flags: "wx", mode: 0o600 }),
  );
  if (receivedBytes !== input.expectedBytes) {
    throw new Error("clip_vps_input_size_mismatch");
  }
}

async function removeExpiredDirectories(input: {
  directory: string;
  olderThan: number;
}): Promise<number> {
  let entries;
  try {
    entries = await readdir(input.directory, { withFileTypes: true });
  } catch (error) {
    if (isVpsClipStorageMissing(error)) return 0;
    throw error;
  }
  let removed = 0;
  await Promise.all(entries.map(async (entry) => {
    if (!entry.isDirectory()) return;
    const path = join(input.directory, entry.name);
    const details = await stat(path);
    if (details.mtimeMs <= input.olderThan) {
      await rm(path, { recursive: true, force: true });
      removed += 1;
    }
  }));
  return removed;
}

export async function cleanupExpiredVpsClipInputs(input: {
  rootDir?: string;
  now?: number;
} = {}): Promise<{ incompleteRemoved: number; readyRemoved: number }> {
  const rootDir = resolveRoot(input.rootDir);
  const now = input.now ?? Date.now();
  return {
    incompleteRemoved: await removeExpiredDirectories({
      directory: join(rootDir, "incomplete"),
      olderThan: now - INCOMPLETE_TTL_MS,
    }),
    readyRemoved: await removeExpiredDirectories({
      directory: join(rootDir, "ready"),
      olderThan: now - READY_TTL_MS,
    }),
  };
}

export function isVpsClipStorageMissing(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; message?: unknown };
  return (
    record.code === "ENOENT" ||
    record.message === "clip_vps_multipart_missing"
  );
}
