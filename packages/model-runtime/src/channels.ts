import axios from "axios";
import type { ModelListFormat } from "@infinite-canvas/shared/channels";
import { ModelExecutionError } from "@infinite-canvas/shared/model-http";
import { buildModelApiUrl } from "./script.js";

export type FetchedChannelModel = {
    name: string;
    supportedEndpointTypes?: string[];
};

export async function fetchChannelModelEntries(baseUrl: string, apiKey: string, format: ModelListFormat, mapUrl: (url: string) => string, signal?: AbortSignal): Promise<FetchedChannelModel[]> {
    const base = baseUrl.replace(/\/+$/, "");
    const root = /\/v1(?:beta)?$/i.test(base) ? base : `${base}/v1beta`;
    const endpoint = format === "gemini" ? `${root}/models` : buildModelApiUrl(baseUrl, "/models");
    const url = mapUrl(endpoint);
    try {
        const response = await axios.get(url, {
            headers: format === "gemini" ? { "x-goog-api-key": apiKey, "Content-Type": "application/json" } : { Authorization: `Bearer ${apiKey}` },
            signal,
        });
        if (response.data.error) throw new axios.AxiosError("Model list failed", undefined, response.config, response.request, response);
        const rawItems: Array<{ name?: string; id?: string; supported_endpoint_types?: unknown }> = format === "gemini"
            ? (response.data.models || [])
            : (response.data.data || []);
        const byName = new Map<string, FetchedChannelModel>();
        for (const item of rawItems) {
            const name = format === "gemini" ? item.name?.replace(/^models\//, "") : item.id;
            if (!name) continue;
            const supportedEndpointTypes = Array.isArray(item.supported_endpoint_types)
                ? item.supported_endpoint_types.filter((entry): entry is string => typeof entry === "string" && entry.length > 0)
                : undefined;
            const prev = byName.get(name);
            if (!prev || (!prev.supportedEndpointTypes?.length && supportedEndpointTypes?.length)) {
                byName.set(name, { name, supportedEndpointTypes: supportedEndpointTypes?.length ? supportedEndpointTypes : undefined });
            }
        }
        return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
        signal?.throwIfAborted();
        if (axios.isCancel(error)) throw error;
        if (axios.isAxiosError(error)) {
            const status = error.response?.status;
            console.warn("[channels] model list request failed", { status, code: error.code });
            if (status === 401 || status === 403 || error.response?.data?.error?.code === "invalid_api_key") throw new ModelExecutionError("MODEL_LIST_AUTH");
            if (status === 429) throw new ModelExecutionError("MODEL_LIST_LIMITED");
            if (!error.response) throw new ModelExecutionError(url !== endpoint ? "MODEL_PROXY" : "MODEL_LIST_CONNECTION");
        }
        throw new ModelExecutionError("MODEL_LIST_FAILED");
    }
}

export async function fetchChannelModels(baseUrl: string, apiKey: string, format: ModelListFormat, mapUrl: (url: string) => string, signal?: AbortSignal): Promise<string[]> {
    const entries = await fetchChannelModelEntries(baseUrl, apiKey, format, mapUrl, signal);
    return entries.map((entry) => entry.name);
}
