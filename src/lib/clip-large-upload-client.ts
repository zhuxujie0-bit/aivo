"use client";

const DB_NAME = "aivo-clip-uploads";
const DB_VERSION = 1;
const STORE_NAME = "uploads";
const CLIP_PART_BYTES = 64 * 1024 * 1024;
const CLIP_MAX_BYTES = 10 * 1024 ** 3;
const MAX_UPLOAD_WORKERS = 3;
const MAX_PART_RETRIES = 3;

interface StoredUploadPart {
  partNumber: number;
  etag: string;
}

interface StoredClipUpload {
  fingerprint: string;
  uploadId: string;
  fileName: string;
  fileSize: number;
  lastModified: number;
  completedParts: StoredUploadPart[];
  state: "uploading" | "ready";
  updatedAt: number;
}

interface InitUploadResponse {
  upload?: {
    id?: string;
    state?: string;
    expectedBytes?: number;
  };
  partSize?: number;
  maxBytes?: number;
  resumed?: boolean;
}

interface PartUrlResponse {
  url?: string;
}

export interface ClipMultipartUploadProgress {
  uploadId: string;
  state: "initializing" | "uploading" | "completing" | "completed";
  uploadedBytes: number;
  totalBytes: number;
  bytesPerSecond: number;
  partNumber: number;
  partCount: number;
}

export interface UploadClipFileMultipartOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ClipMultipartUploadProgress) => void;
}

export interface ClipMultipartUploadResult {
  uploadId: string;
  resumed: boolean;
}

export class ClipMultipartUploadError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "ClipMultipartUploadError";
  }
}

export function clipUploadFingerprint(file: Pick<File, "name" | "size" | "lastModified">): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function assertBrowser(): void {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    throw new ClipMultipartUploadError("当前浏览器不支持断点续传存储");
  }
}

function contentTypeForClip(file: File): string {
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "mp4") return "video/mp4";
  if (extension === "mov") return "video/quicktime";
  if (extension === "webm") return "video/webm";
  throw new ClipMultipartUploadError("仅支持 MP4、MOV 或 WebM 视频");
}

function validateFile(file: File): void {
  contentTypeForClip(file);
  if (!Number.isSafeInteger(file.size) || file.size <= 0) {
    throw new ClipMultipartUploadError("视频文件为空或大小无效");
  }
  if (file.size > CLIP_MAX_BYTES) {
    throw new ClipMultipartUploadError("AI 视频剪辑单个文件最大 10GB", 413);
  }
}

function openUploadDatabase(): Promise<IDBDatabase> {
  assertBrowser();
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore("uploads", { keyPath: "fingerprint" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("无法打开续传记录"));
  });
}

async function readStoredUpload(fingerprint: string): Promise<StoredClipUpload | null> {
  const db = await openUploadDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(fingerprint);
      request.onsuccess = () => resolve((request.result as StoredClipUpload | undefined) || null);
      request.onerror = () => reject(request.error || new Error("无法读取续传记录"));
    });
  } finally {
    db.close();
  }
}

async function writeStoredUpload(record: StoredClipUpload): Promise<void> {
  const db = await openUploadDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("无法保存续传记录"));
      tx.onabort = () => reject(tx.error || new Error("续传记录写入已取消"));
    });
  } finally {
    db.close();
  }
}

async function deleteStoredUpload(fingerprint: string): Promise<void> {
  const db = await openUploadDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(fingerprint);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("无法清理续传记录"));
      tx.onabort = () => reject(tx.error || new Error("续传记录清理已取消"));
    });
  } finally {
    db.close();
  }
}

async function findStoredUploadById(uploadId: string): Promise<StoredClipUpload | null> {
  const db = await openUploadDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => {
        const records = (request.result as StoredClipUpload[]) || [];
        resolve(records.find((record) => record.uploadId === uploadId) || null);
      };
      request.onerror = () => reject(request.error || new Error("无法查找续传记录"));
    });
  } finally {
    db.close();
  }
}

async function postJson<T>(path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new ClipMultipartUploadError(
      typeof data.error === "string" && data.error
        ? data.error
        : `上传请求失败 (${response.status})`,
      response.status,
    );
  }
  return data;
}

function abortError(): DOMException {
  return new DOMException("上传已取消", "AbortError");
}

function wait(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, delayMs);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function putPart(
  signedUrl: string,
  data: Blob,
  signal: AbortSignal | undefined,
  onProgress: (loaded: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    xhr.open("PUT", signedUrl);
    xhr.upload.onprogress = (event) => onProgress(Math.min(data.size, event.loaded));
    xhr.onload = () => {
      cleanup();
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new ClipMultipartUploadError(`分片上传失败 (${xhr.status})`, xhr.status));
        return;
      }
      const etag = xhr.getResponseHeader("ETag")?.trim() || "";
      if (!etag) {
        reject(new ClipMultipartUploadError("对象存储未返回 ETag，请检查 CORS 配置"));
        return;
      }
      onProgress(data.size);
      resolve(etag);
    };
    xhr.onerror = () => {
      cleanup();
      reject(new ClipMultipartUploadError("分片上传网络错误"));
    };
    xhr.onabort = () => {
      cleanup();
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    xhr.send(data);
  });
}

function partBytes(fileSize: number, partNumber: number): number {
  const start = (partNumber - 1) * CLIP_PART_BYTES;
  return Math.max(0, Math.min(CLIP_PART_BYTES, fileSize - start));
}

export async function uploadClipFileMultipart(
  file: File,
  options: UploadClipFileMultipartOptions = {},
): Promise<ClipMultipartUploadResult> {
  assertBrowser();
  validateFile(file);
  const { signal, onProgress } = options;
  if (signal?.aborted) throw abortError();

  const fingerprint = clipUploadFingerprint(file);
  const previous = await readStoredUpload(fingerprint);
  const init = await postJson<InitUploadResponse>(
    "/api/clip/uploads/init",
    {
      fileName: file.name,
      size: file.size,
      contentType: contentTypeForClip(file),
      fingerprint,
    },
    signal,
  );
  const uploadId = init.upload?.id?.trim() || "";
  if (!uploadId) throw new ClipMultipartUploadError("上传服务未返回 uploadId");
  if (init.upload?.expectedBytes !== file.size) {
    throw new ClipMultipartUploadError("服务端上传记录与当前文件大小不一致", 409);
  }
  if (init.partSize !== CLIP_PART_BYTES) {
    throw new ClipMultipartUploadError("服务端分片大小配置不一致", 409);
  }

  const partCount = Math.ceil(file.size / CLIP_PART_BYTES);
  const completed = new Map<number, string>();
  if (previous?.uploadId === uploadId) {
    for (const part of previous.completedParts) {
      if (part.partNumber >= 1 && part.partNumber <= partCount && part.etag) {
        completed.set(part.partNumber, part.etag);
      }
    }
  }
  let record: StoredClipUpload = {
    fingerprint,
    uploadId,
    fileName: file.name,
    fileSize: file.size,
    lastModified: file.lastModified,
    completedParts: [...completed].map(([partNumber, etag]) => ({ partNumber, etag })),
    state: init.upload?.state === "ready" ? "ready" : "uploading",
    updatedAt: Date.now(),
  };
  await writeStoredUpload(record);

  const completedBytes = () =>
    [...completed.keys()].reduce((total, partNumber) => total + partBytes(file.size, partNumber), 0);
  const emit = (
    state: ClipMultipartUploadProgress["state"],
    partNumber: number,
    inFlight = new Map<number, number>(),
    startedAt = performance.now(),
    initialBytes = completedBytes(),
  ) => {
    const uploadedBytes = Math.min(
      file.size,
      completedBytes() + [...inFlight.values()].reduce((sum, value) => sum + value, 0),
    );
    const elapsedSeconds = Math.max(0.001, (performance.now() - startedAt) / 1000);
    onProgress?.({
      uploadId,
      state,
      uploadedBytes,
      totalBytes: file.size,
      bytesPerSecond: Math.max(0, (uploadedBytes - initialBytes) / elapsedSeconds),
      partNumber,
      partCount,
    });
  };

  if (record.state === "ready") {
    emit("completed", partCount);
    return { uploadId, resumed: true };
  }

  const missingParts = Array.from({ length: partCount }, (_, index) => index + 1).filter(
    (partNumber) => !completed.has(partNumber),
  );
  const inFlight = new Map<number, number>();
  const startedAt = performance.now();
  const initialBytes = completedBytes();
  let nextPartIndex = 0;
  let persistChain = Promise.resolve();
  const persist = () => {
    record = {
      ...record,
      completedParts: [...completed]
        .map(([partNumber, etag]) => ({ partNumber, etag }))
        .sort((a, b) => a.partNumber - b.partNumber),
      updatedAt: Date.now(),
    };
    const snapshot = record;
    persistChain = persistChain.then(() => writeStoredUpload(snapshot));
    return persistChain;
  };

  emit("uploading", missingParts[0] || partCount, inFlight, startedAt, initialBytes);
  const worker = async () => {
    while (nextPartIndex < missingParts.length) {
      const partNumber = missingParts[nextPartIndex++];
      const start = (partNumber - 1) * CLIP_PART_BYTES;
      const blob = file.slice(start, Math.min(file.size, start + CLIP_PART_BYTES));
      let lastError: unknown;
      for (let retry = 0; retry <= MAX_PART_RETRIES; retry += 1) {
        if (signal?.aborted) throw abortError();
        inFlight.set(partNumber, 0);
        emit("uploading", partNumber, inFlight, startedAt, initialBytes);
        try {
          const signed = await postJson<PartUrlResponse>(
            "/api/clip/uploads/part-url",
            { uploadId, partNumber },
            signal,
          );
          const signedUrl = signed.url?.trim() || "";
          if (!signedUrl) throw new ClipMultipartUploadError("上传服务未返回分片地址");
          const etag = await putPart(signedUrl, blob, signal, (loaded) => {
            inFlight.set(partNumber, loaded);
            emit("uploading", partNumber, inFlight, startedAt, initialBytes);
          });
          inFlight.delete(partNumber);
          completed.set(partNumber, etag);
          await persist();
          emit("uploading", partNumber, inFlight, startedAt, initialBytes);
          lastError = undefined;
          break;
        } catch (error) {
          inFlight.delete(partNumber);
          if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) {
            throw error;
          }
          lastError = error;
          if (retry < MAX_PART_RETRIES) await wait(500 * 2 ** retry, signal);
        }
      }
      if (lastError) throw lastError;
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(MAX_UPLOAD_WORKERS, missingParts.length) }, () => worker()),
  );
  await persistChain;
  emit("completing", partCount, inFlight, startedAt, initialBytes);
  await postJson(
    "/api/clip/uploads/complete",
    {
      uploadId,
      parts: [...completed]
        .map(([partNumber, etag]) => ({ partNumber, etag }))
        .sort((a, b) => a.partNumber - b.partNumber),
    },
    signal,
  );
  record = { ...record, state: "ready", updatedAt: Date.now() };
  await writeStoredUpload(record);
  emit("completed", partCount, inFlight, startedAt, initialBytes);
  return { uploadId, resumed: Boolean(init.resumed || previous) };
}

export async function abortClipFileMultipart(fileOrUploadId: File | string): Promise<void> {
  assertBrowser();
  const stored =
    typeof fileOrUploadId === "string"
      ? await findStoredUploadById(fileOrUploadId)
      : await readStoredUpload(clipUploadFingerprint(fileOrUploadId));
  const uploadId = typeof fileOrUploadId === "string" ? fileOrUploadId : stored?.uploadId || "";
  if (!uploadId) return;
  await postJson("/api/clip/uploads/abort", { uploadId });
  if (stored) await deleteStoredUpload(stored.fingerprint);
}
