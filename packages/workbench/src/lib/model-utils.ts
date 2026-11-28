import type { ChannelModel } from "@infinite-canvas/shared/channels";
import type { ModelCapability } from "@infinite-canvas/shared/models";

const VIDEO_KEYWORDS = ["video", "sora", "veo", "kling", "hailuo", "minimax-h3", "seedance", "vidu", "runway", "luma", "pixverse", "jimeng", "magi", "cogvideo", "hunyuan-video", "skyreels", "ltx", "mochi", "pika", "t2v", "i2v", "r2v", "kf2v", "s2v", "gemini-omni", "即梦", "可灵", "海螺"];
const AUDIO_KEYWORDS = ["audio", "tts", "speech", "voice", "music", "sound", "suno", "lyria"];
const IMAGE_KEYWORDS = ["seedream", "gpt-image", "qwen-image", "image", "dall-e", "dalle", "imagen", "flux", "sdxl", "stable-diffusion", "midjourney", "t2i", "i2i", "nano-banana", "nano_banana", "nano banana", "nanobanana"];

function guessCapabilityFromEndpoints(supportedEndpointTypes?: readonly string[]): ModelCapability | undefined {
    if (!supportedEndpointTypes?.length) return undefined;
    const lower = supportedEndpointTypes.map((item) => item.toLowerCase());
    if (lower.some((item) => item.includes("video"))) return "video";
    if (lower.some((item) => item === "image-generation" || item.includes("image"))) return "image";
    if (lower.some((item) => item.includes("audio") || item.includes("speech"))) return "audio";
    return undefined;
}

/**
 * 按网关端点类型或模型名称预选模型的用途，保存后的用途由用户选择决定。
 */
export function guessCapability(name: string, supportedEndpointTypes?: readonly string[]): ModelCapability {
    const endpointCapability = guessCapabilityFromEndpoints(supportedEndpointTypes);
    if (endpointCapability) return endpointCapability;
    const value = name.toLowerCase();
    if (AUDIO_KEYWORDS.some((keyword) => value.includes(keyword))) return "audio";
    if (IMAGE_KEYWORDS.some((keyword) => value.includes(keyword))) return "image";
    if (VIDEO_KEYWORDS.some((keyword) => value.includes(keyword))) return "video";
    if (/(?:^|[\/_-])wan(?:x|[-_.]*\d)/.test(value)) return "video";
    if (/(?:^|[\/_-])h3(?=[\/_-]|$)/.test(value)) return "video";
    return "text";
}

/**
 * 新增模型或切换用途时，按名称和用途预选调用脚本。
 */
export function defaultCallScriptId(name: string, capability: ModelCapability) {
    if (capability === "image") {
        if (/gemini|nano[-_ ]?banana/i.test(name)) return "gemini-image";
        if (/grok.*image/i.test(name)) return "grok-image";
        return "ahabird-image";
    }
    if (capability === "video") {
        if (/^doubao-seedance/i.test(name)) return "seedance-video";
        if (/^wan/i.test(name)) return "wan-video";
        if (/grok.*video/i.test(name)) return "grok-video-generations";
        return "ahabird-video";
    }
    if (capability === "audio") {
        return /tts|speech/i.test(name) ? "openai-audio" : "openai-chat-audio";
    }
    if (/claude/i.test(name)) return "anthropic-text";
    if (/gemini/i.test(name)) return "gemini-text";
    if (/^(?:gpt-5|o1|o3|o4|codex)/i.test(name)) return "openai-text";
    return "openai-chat-text";
}

/**
 * 为手动添加和拉取的模型生成初始配置。
 */
export function detectChannelModel(name: string, supportedEndpointTypes?: readonly string[]): ChannelModel {
    const capability = guessCapability(name, supportedEndpointTypes);
    return { name, capability, scriptId: defaultCallScriptId(name, capability) };
}

/**
 * 仅升级默认回落为文本的模型，避免覆盖用户手工改过的用途或调用脚本。
 */
export function upgradeDefaultChannelModel(model: ChannelModel, supportedEndpointTypes?: readonly string[]): ChannelModel {
    if (model.capability !== "text" || (model.scriptId && model.scriptId !== "openai-chat-text")) {
        return model;
    }
    const detected = guessCapability(model.name, supportedEndpointTypes);
    if (detected === "text") return model;
    return { ...model, capability: detected, scriptId: defaultCallScriptId(model.name, detected) };
}

/**
 * 按模型名称识别品牌图标，未识别时由展示组件使用通用图标。
 */
export function resolveModelIcon(model: string) {
    const name = model.toLowerCase();
    if (name.includes("claude") || name.includes("anthropic")) return "/icons/claude.svg";
    if (name.includes("gemini") || name.includes("google") || name.includes("lyria")) return "/icons/gemini.svg";
    if (name.includes("gpt") || name.includes("openai")) return "/icons/openai.svg";
    if (name.includes("grok")) return "/icons/grok.svg";
    if (name.includes("suno")) return "/icons/suno.svg";
    if (name.includes("deepseek")) return "/icons/deepseek.svg";
    if (name.includes("glm")) return "/icons/glm.svg";
    return "";
}

/** 只有 currentColor 的单色图标在暗色下反色；带品牌色的图标保持原色。 */
const MONOCHROME_ICONS = new Set(["/icons/openai.svg", "/icons/grok.svg", "/icons/suno.svg"]);

export function isMonochromeModelIcon(icon: string) {
    return MONOCHROME_ICONS.has(icon);
}
