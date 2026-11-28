import assert from "node:assert/strict";
import { test } from "node:test";
import { toModelError } from "@infinite-canvas/model-runtime/execute";
import { uploadGatewayMedia } from "@infinite-canvas/model-runtime/object-storage";
import { defaultCallScriptId, detectChannelModel, guessCapability, upgradeDefaultChannelModel } from "../src/lib/model-utils.ts";

test("detectChannelModel routes AhaBird text, image, and video models accurately", () => {
    assert.deepEqual(detectChannelModel("gpt-image-2"), { name: "gpt-image-2", capability: "image", scriptId: "ahabird-image" });
    assert.deepEqual(detectChannelModel("doubao-seedream-4-5-251128"), { name: "doubao-seedream-4-5-251128", capability: "image", scriptId: "ahabird-image" });
    assert.deepEqual(detectChannelModel("qwen-image-edit-plus"), { name: "qwen-image-edit-plus", capability: "image", scriptId: "ahabird-image" });
    assert.deepEqual(detectChannelModel("nano-banana-pro"), { name: "nano-banana-pro", capability: "image", scriptId: "gemini-image" });
    assert.deepEqual(detectChannelModel("Seedance-2.5-720p-flash"), { name: "Seedance-2.5-720p-flash", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("sora-2"), { name: "sora-2", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("veo-3.1-generate-preview"), { name: "veo-3.1-generate-preview", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("kling-v3"), { name: "kling-v3", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("MiniMax-H3"), { name: "MiniMax-H3", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("H3-768P-28s"), { name: "H3-768P-28s", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("LJ-wan-3.0-480p"), { name: "LJ-wan-3.0-480p", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("Magi-2"), { name: "Magi-2", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("Magi-2-30s"), { name: "Magi-2-30s", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("custom-relay-model", ["openai-video"]), { name: "custom-relay-model", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("custom-img-model", ["image-generation", "openai"]), { name: "custom-img-model", capability: "image", scriptId: "ahabird-image" });
    assert.deepEqual(upgradeDefaultChannelModel({ name: "H3-768P-28s", capability: "text", scriptId: "openai-chat-text" }), { name: "H3-768P-28s", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(upgradeDefaultChannelModel({ name: "H3-768P-28s", capability: "text", scriptId: "anthropic-text" }), { name: "H3-768P-28s", capability: "text", scriptId: "anthropic-text" });
    assert.deepEqual(detectChannelModel("viduq3-pro"), { name: "viduq3-pro", capability: "video", scriptId: "ahabird-video" });
    assert.deepEqual(detectChannelModel("doubao-seedance-2-0-260128"), { name: "doubao-seedance-2-0-260128", capability: "video", scriptId: "seedance-video" });
    assert.deepEqual(detectChannelModel("wan3.0-video"), { name: "wan3.0-video", capability: "video", scriptId: "wan-video" });
    assert.equal(guessCapability("claude-sonnet-4-5"), "text");
    assert.equal(defaultCallScriptId("claude-sonnet-4-5", "text"), "anthropic-text");
    assert.equal(defaultCallScriptId("gemini-2.5-pro", "text"), "gemini-text");
    assert.equal(defaultCallScriptId("deepseek-chat", "text"), "openai-chat-text");
});

test("uploadGatewayMedia skips public URLs and uploads local blobs via /v1/media/uploads", async () => {
    const publicUrl = "https://cdn.example.com/already-public.png";
    const passthrough = await uploadGatewayMedia(
        publicUrl,
        { baseUrl: "https://api.ahabird.com", apiKey: "sk-test" },
        async () => { throw new Error("should not read public URL"); },
        (url) => url,
    );
    assert.equal(passthrough, publicUrl);

    const calls: Array<{ url: string; method?: string; headers?: HeadersInit; body?: unknown }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, method: init?.method, headers: init?.headers, body: init?.body });
        if (url === "https://api.ahabird.com/v1/media/uploads") {
            return new Response(JSON.stringify({
                media_id: "med_123",
                upload: { method: "PUT", url: "https://storage.example.com/upload/med_123", headers: { "Content-Type": "image/jpeg" } },
            }), { status: 201, headers: { "Content-Type": "application/json" } });
        }
        if (url === "https://storage.example.com/upload/med_123") {
            return new Response(null, { status: 200 });
        }
        if (url === "https://api.ahabird.com/v1/media/med_123/complete") {
            return new Response(JSON.stringify({ media_id: "med_123", url: "https://cdn.ahabird.com/med_123.jpg" }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
            });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    try {
        const blob = new Blob(["jpg-bytes"], { type: "image/jpg" });
        const uploadedUrl = await uploadGatewayMedia(
            blob,
            { baseUrl: "https://api.ahabird.com", apiKey: "sk-test" },
            async (source) => source as Blob,
            (url) => url,
        );
        assert.equal(uploadedUrl, "https://cdn.ahabird.com/med_123.jpg");
        assert.equal(calls.length, 3);
        assert.equal(calls[0].body, JSON.stringify({ size: blob.size, content_type: "image/jpeg" }));
        assert.equal(calls[1].method, "PUT");
        assert.equal(calls[2].method, "POST");
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("uploadGatewayMedia retries 429/media_pending and preserves gateway error details for toModelError", async () => {
    let ticketAttempts = 0;
    let completeAttempts = 0;
    let uploadCredentials: RequestCredentials | undefined;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "https://api.ahabird.com/v1/media/uploads") {
            ticketAttempts += 1;
            if (ticketAttempts === 1) {
                return new Response(JSON.stringify({ error: { message: "rate limited" } }), {
                    status: 429,
                    headers: { "Content-Type": "application/json", "Retry-After": "0.01" },
                });
            }
            return new Response(JSON.stringify({
                media_id: "med_retry",
                upload: { method: "PUT", url: "https://storage.example.com/upload/med_retry", headers: { "Content-Type": "image/png" } },
            }), { status: 201, headers: { "Content-Type": "application/json" } });
        }
        if (url === "https://storage.example.com/upload/med_retry") {
            uploadCredentials = init?.credentials;
            return new Response(null, { status: 200 });
        }
        if (url === "https://api.ahabird.com/v1/media/med_retry/complete") {
            completeAttempts += 1;
            if (completeAttempts === 1) {
                return new Response(JSON.stringify({ error: { code: "media_pending", message: "pending" } }), {
                    status: 425,
                    headers: { "Content-Type": "application/json" },
                });
            }
            return new Response(JSON.stringify({ media_id: "med_retry", url: "https://cdn.ahabird.com/med_retry.png" }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
            });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    try {
        const blob = new Blob(["png"], { type: "image/png" });
        const url = await uploadGatewayMedia(
            blob,
            { baseUrl: "https://api.ahabird.com", apiKey: "sk-test" },
            async (source) => source as Blob,
            (target) => target,
        );
        assert.equal(url, "https://cdn.ahabird.com/med_retry.png");
        assert.equal(ticketAttempts, 2);
        assert.equal(completeAttempts, 2);
        assert.equal(uploadCredentials, "omit");

        globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "temporary media unavailable" } }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
        })) as typeof fetch;

        await assert.rejects(
            () => uploadGatewayMedia(
                blob,
                { baseUrl: "https://api.ahabird.com", apiKey: "sk-test" },
                async (source) => source as Blob,
                (target) => target,
            ).catch((error) => {
                throw toModelError(error);
            }),
            (error: unknown) => {
                assert.ok(error instanceof Error);
                assert.equal(error.message, "temporary media unavailable");
                return true;
            },
        );
    } finally {
        globalThis.fetch = originalFetch;
    }
});
