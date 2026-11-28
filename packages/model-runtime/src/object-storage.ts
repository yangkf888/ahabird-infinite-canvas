import { AwsClient } from "aws4fetch";
import ipaddr from "ipaddr.js";
import mime from "mime/lite";
import { nanoid } from "nanoid";
import type { ObjectStorageConfig } from "@infinite-canvas/shared/object-storage";

/**
 * 公网域名的可达性由存储服务保证；本地地址和非公网 IP 需要转存。
 */
export function isPublicMediaUrl(source: string) {
    if (!URL.canParse(source)) return false;
    const url = new URL(source);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return false;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (ipaddr.isValid(host)) return ipaddr.process(host).range() === "unicast";
    return host.includes(".") && !/(^|\.)(localhost|local|localdomain|internal|lan|test|invalid)\.?$/.test(host);
}

export type GatewayMediaConfig = {
    baseUrl: string;
    apiKey: string;
};

function normalizeGatewayMimeType(rawType: string, source: string | Blob): string {
    const type = String(rawType || "").split(";")[0].trim().toLowerCase();
    if (type === "image/jpg") return "image/jpeg";
    if (type === "audio/mp3") return "audio/mpeg";
    if (["image/png", "image/jpeg", "image/gif", "image/webp", "audio/mpeg", "audio/wav", "video/mp4"].includes(type)) return type;
    if (typeof source === "string") {
        if (source.startsWith("data:video/") || /\.mp4(?:[?#]|$)/i.test(source)) return "video/mp4";
        if (source.startsWith("data:audio/wav") || /\.wav(?:[?#]|$)/i.test(source)) return "audio/wav";
        if (source.startsWith("data:audio/") || /\.mp3(?:[?#]|$)/i.test(source)) return "audio/mpeg";
        if (/\.jpe?g(?:[?#]|$)/i.test(source)) return "image/jpeg";
        if (/\.webp(?:[?#]|$)/i.test(source)) return "image/webp";
        if (/\.gif(?:[?#]|$)/i.test(source)) return "image/gif";
    }
    return "image/png";
}

function gatewayApiRoot(baseUrl: string) {
    const base = baseUrl.replace(/\/+$/, "");
    return base.toLowerCase().endsWith("/v1") ? base : `${base}/v1`;
}

function sleepWithSignal(ms: number, signal?: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
        }
        const onAbort = () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}

async function readGatewayResponseData(response: Response): Promise<unknown> {
    try {
        if (response.headers?.get("content-type")?.includes("json")) {
            return await response.json();
        }
        const text = await response.text();
        return text ? { message: text } : undefined;
    } catch {
        return undefined;
    }
}

function parseRetryDelayMs(response: Response, attempt: number): number {
    const retryAfter = Number(response.headers?.get("retry-after"));
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
        return Math.min(10000, Math.ceil(retryAfter * 1000));
    }
    return [500, 1000, 2000][attempt] ?? 2000;
}

async function fetchGatewayWithRetry(
    url: string,
    init: RequestInit,
    signal?: AbortSignal,
    shouldRetryPending?: (status: number, data: unknown) => boolean,
): Promise<{ response: Response; errorData?: unknown }> {
    for (let attempt = 0; ; attempt++) {
        const response = await fetch(url, { ...init, signal });
        if (response.ok) return { response };
        const data = await readGatewayResponseData(response);
        const isPending = Boolean(shouldRetryPending?.(response.status, data));
        if ((response.status === 429 || isPending) && attempt < 3) {
            await sleepWithSignal(parseRetryDelayMs(response, attempt), signal);
            continue;
        }
        return { response, errorData: data };
    }
}

/**
 * 通过中转站内置临时媒体接口（/v1/media/uploads -> 直传 -> /complete）将本地素材转为公网临时 URL。
 */
export async function uploadGatewayMedia(
    source: string | Blob,
    gateway: GatewayMediaConfig,
    toBlob: (source: string | Blob) => Promise<Blob>,
    mapUrl: (url: string) => string,
    signal?: AbortSignal,
): Promise<string> {
    signal?.throwIfAborted();
    if (typeof source === "string" && isPublicMediaUrl(source)) return source;
    if (!gateway.baseUrl || !gateway.apiKey) {
        throw new Error("SCRIPT_STORAGE_REQUIRED");
    }
    try {
        const blob = await toBlob(source);
        const contentType = normalizeGatewayMimeType(blob.type, source);
        const apiRoot = gatewayApiRoot(gateway.baseUrl);
        const authHeaders = { Authorization: `Bearer ${gateway.apiKey}` };
        const { response: ticketRes, errorData: ticketErrorData } = await fetchGatewayWithRetry(
            mapUrl(`${apiRoot}/media/uploads`),
            {
                method: "POST",
                headers: { ...authHeaders, "Content-Type": "application/json" },
                body: JSON.stringify({ size: blob.size, content_type: contentType }),
            },
            signal,
        );
        if (!ticketRes.ok) {
            throw new Error(`Media upload ticket failed (${ticketRes.status})`, { cause: { status: ticketRes.status, data: ticketErrorData } });
        }
        const ticket = (await ticketRes.json()) as {
            media_id?: string;
            upload?: { method?: string; url?: string; headers?: Record<string, string> };
        };
        if (!ticket.media_id || !ticket.upload?.url) {
            throw new Error("Invalid media upload ticket");
        }
        const uploadHeaders = ticket.upload.headers && Object.keys(ticket.upload.headers).length ? ticket.upload.headers : { "Content-Type": contentType };
        const uploadRes = await fetch(mapUrl(ticket.upload.url), {
            method: ticket.upload.method || "PUT",
            headers: uploadHeaders,
            body: blob,
            credentials: "omit",
            signal,
        });
        if (!uploadRes.ok) {
            const uploadErrorData = await readGatewayResponseData(uploadRes);
            throw new Error(`Media direct upload failed (${uploadRes.status})`, { cause: { status: uploadRes.status, data: uploadErrorData } });
        }
        const { response: completeRes, errorData: completeErrorData } = await fetchGatewayWithRetry(
            mapUrl(`${apiRoot}/media/${encodeURIComponent(ticket.media_id)}/complete`),
            {
                method: "POST",
                headers: authHeaders,
            },
            signal,
            (status, data) => {
                if (status === 425) return true;
                const code = (data as { error?: { code?: string } } | undefined)?.error?.code;
                return code === "media_pending";
            },
        );
        if (!completeRes.ok) {
            throw new Error(`Media upload complete failed (${completeRes.status})`, { cause: { status: completeRes.status, data: completeErrorData } });
        }
        const view = (await completeRes.json()) as { url?: string };
        if (!view.url) {
            throw new Error("Media URL missing from complete response");
        }
        return view.url;
    } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof Error && error.message === "SCRIPT_STORAGE_REQUIRED") throw error;
        const responseCause = error instanceof Error ? (error.cause as { status?: number; data?: unknown } | undefined) : undefined;
        throw new Error("SCRIPT_STORAGE_UPLOAD_FAILED", { cause: responseCause?.status !== undefined ? responseCause : error });
    }
}

/**
 * 已有公开链接原样返回；仅上传不能被模型服务直接读取的本地素材。
 */
export async function uploadPublicMedia(source: string | Blob, storage: ObjectStorageConfig, toBlob: (source: string | Blob) => Promise<Blob>, mapUrl: (url: string) => string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (typeof source === "string" && isPublicMediaUrl(source)) return source;
    if (!storage.endpoint || !storage.region || !storage.bucket || !storage.accessKeyId || !storage.secretAccessKey || !storage.publicBaseUrl) {
        throw new Error("SCRIPT_STORAGE_REQUIRED");
    }
    if (!isPublicMediaUrl(storage.publicBaseUrl)) throw new Error("SCRIPT_STORAGE_PUBLIC_URL_REQUIRED");
    if (!URL.canParse(storage.endpoint) || !["http:", "https:"].includes(new URL(storage.endpoint).protocol)) {
        throw new Error("SCRIPT_STORAGE_UPLOAD_FAILED");
    }
    try {
        const blob = await toBlob(source);
        const extension = blob.type === "audio/mpeg" ? "mp3" : mime.getExtension(blob.type);
        const key = "references/" + nanoid() + (extension ? "." + extension : "");
        const target = new URL(storage.endpoint);
        if (storage.forcePathStyle) {
            target.pathname = target.pathname.replace(/\/$/, "") + "/" + encodeURIComponent(storage.bucket) + "/" + key;
        } else {
            target.hostname = storage.bucket + "." + target.hostname;
            target.pathname = target.pathname.replace(/\/$/, "") + "/" + key;
        }
        const client = new AwsClient({
            accessKeyId: storage.accessKeyId,
            secretAccessKey: storage.secretAccessKey,
            service: "s3",
            region: storage.region,
        });
        const body = await blob.arrayBuffer();
        const signed = await client.sign(target.href, {
            method: "PUT",
            headers: { "Content-Type": blob.type },
            body,
            signal,
        });
        const response = await fetch(mapUrl(signed.url), {
            method: "PUT",
            headers: signed.headers,
            body,
            signal,
        });
        if (!response.ok) throw new Error("Object upload failed");
        const publicUrl = new URL(storage.publicBaseUrl);
        publicUrl.pathname = publicUrl.pathname.replace(/\/$/, "") + "/" + key;
        return publicUrl.href;
    } catch (error) {
        signal?.throwIfAborted();
        throw new Error("SCRIPT_STORAGE_UPLOAD_FAILED", { cause: error });
    }
}
