import type { CallScript } from "@infinite-canvas/shared/models";
import { createCallScriptSource } from "./template.js";

export const ahabirdScripts: CallScript[] = [
    {
        id: "ahabird-image",
        name: "AhaBird 统一生图协议",
        description: "生图：POST /v1/images/generations\n编辑：POST /v1/images/edits（自动通过 /v1/media/uploads 上传参考图）",
        logo: "/icons/openai.svg",
        invertInDark: true,
        capability: "image",
        source: createCallScriptSource("image", String.raw`const { model, prompt, images, options, utils } = params;
const count = Math.max(1, Math.min(15, Math.floor(Number(options.count) || 1)));
const quality = ["low", "medium", "high", "xhigh", "max"].includes(options.quality) ? options.quality : undefined;
const isSeedream = /seedream/i.test(model);
const isAliImage = /^(?:qwen[-_]?image|wan)/i.test(model);
const imageUrls = [];
for (const source of images) {
    imageUrls.push(await utils.toPublicUrl(source));
}

let size = options.size;
if (isSeedream && size) {
    const match = String(size).match(/^(\d+)x(\d+)$/i);
    if (match && Number(match[1]) * Number(match[2]) < 3686400 && /seedream[-_.]?(?:4[-_.]?5|5[-_.]?0(?![-_.]?(?:pro|flash)))/i.test(model)) {
        const w = Number(match[1]);
        const h = Number(match[2]);
        const scale = Math.sqrt(3686400 / (w * h));
        const align = (v) => Math.max(16, Math.ceil((v * scale) / 16) * 16);
        size = align(w) + "x" + align(h);
    }
}
if (isAliImage && size) {
    size = String(size).replace("x", "*");
}

const body = {
    model,
    prompt,
};
if (size) {
    body.size = size;
}
if (isSeedream) {
    body.n = 1;
    if (count > 1) {
        body.sequential_image_generation = "auto";
        body.sequential_image_generation_options = { max_images: count };
    }
} else {
    body.n = count;
}
if (!isSeedream && !isAliImage && quality) {
    body.quality = quality;
}
if (imageUrls.length) {
    if (isSeedream) {
        body.image = imageUrls;
    } else if (isAliImage) {
        body.images = imageUrls;
    } else {
        body.images = imageUrls.map((url) => ({ image_url: url }));
    }
}

const data = await utils.http.post(imageUrls.length ? "/images/edits" : "/images/generations", body);
if (data.error || (data.code !== undefined && data.code !== 0)) {
    const detail = typeof data.error === "string" ? data.error : data.error?.message || data.message;
    throw new Error(detail ? "image request failed: " + detail : "image request failed");
}
return data.data || data.images || data.results;`),
    },
    {
        id: "ahabird-video",
        name: "AhaBird 统一视频协议",
        description: "创建：POST /v1/videos（JSON）\n查询：GET /v1/videos/{id}\n自动上传参考图/视频/音频",
        logo: "/icons/openai.svg",
        invertInDark: true,
        capability: "video",
        source: createCallScriptSource("video", String.raw`const { model, prompt, images, videos, audios, taskId, options, utils } = params;
if (taskId) {
    const raw = await utils.http.get("/videos/" + encodeURIComponent(taskId));
    if (raw.error || (raw.code !== undefined && raw.code !== 0 && raw.code !== "0")) {
        const detail = typeof raw.error === "string" ? raw.error : raw.error?.message || raw.message;
        return detail ? { status: "failed", message: detail } : { status: "failed" };
    }
    const state = raw.code !== undefined && raw.data ? raw.data : raw;
    const status = String(state.status || "").toLowerCase();
    if (["failed", "cancelled", "expired"].includes(status)) {
        const detail = typeof state.error === "string" ? state.error : state.error?.message || state.fail_reason || state.message;
        return detail ? { status: "failed", message: detail } : { status: "failed" };
    }
    if (state.download_ready === false) {
        return { status: "pending" };
    }
    const url =
        state.video_url ||
        state.url ||
        state.result_url ||
        state.content?.video_url ||
        state.content?.url;
    if (url && (!status || status === "completed" || status === "succeeded")) {
        return {
            status: "completed",
            result: { url },
        };
    }
    if (status === "completed" || status === "succeeded") {
        return {
            status: "completed",
            result: await utils.http.get("/videos/" + encodeURIComponent(taskId) + "/content", {
                responseType: "blob",
            }),
        };
    }
    return { status: "pending" };
}

const imageUrls = [];
const videoUrls = [];
const audioUrls = [];
for (const source of images) {
    imageUrls.push(await utils.toPublicUrl(source));
}
for (const source of videos) {
    videoUrls.push(await utils.toPublicUrl(source));
}
for (const source of audios) {
    audioUrls.push(await utils.toPublicUrl(source));
}

const body = {
    model,
    prompt,
    seconds: Number(options.seconds) || 5,
};
if (options.ratio && options.ratio !== "auto") {
    body.ratio = options.ratio;
}
if (options.resolution) {
    body.resolution = options.resolution;
}
const singleInputRefModel = /(?:^|\/|-|_)(?:sora|veo|kling|hailuo|minimax)(?:-|$)/i.test(model) && !/h3/i.test(model);
if (imageUrls.length === 1 && singleInputRefModel) {
    body.input_reference = imageUrls[0];
} else if (imageUrls.length) {
    body.images = imageUrls;
}
if (videoUrls.length) {
    body.videos = videoUrls;
}
if (audioUrls.length) {
    body.audios = audioUrls;
}

const created = await utils.http.post("/videos", body);
if (created.error || (created.code !== undefined && created.code !== 0 && created.code !== "0")) {
    const detail = typeof created.error === "string" ? created.error : created.error?.message || created.message;
    throw new Error(detail ? "video request failed: " + detail : "video request failed", { cause: { data: created } });
}
const createdId = created.task_id || created.id || created.data?.task_id || created.data?.id;
if (!createdId) {
    throw new Error(created.message ? "video request failed: " + created.message : "video request failed", { cause: { data: created } });
}
return { id: createdId };`),
    },
];
