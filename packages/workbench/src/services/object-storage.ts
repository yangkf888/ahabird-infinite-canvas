import { network } from "@workbench/services/network/runtime";
import { isPublicMediaUrl, uploadGatewayMedia, uploadPublicMedia, type GatewayMediaConfig } from "@infinite-canvas/model-runtime/object-storage";
import { useConfigStore } from "@workbench/stores/use-config-store";
import { useWorkspaceConfigStore, workspaceConfigWrites } from "@workbench/stores/use-workspace-config-store";

function hasConfiguredObjectStorage() {
    const storage = useWorkspaceConfigStore.getState().objectStorage;
    return Boolean(storage.endpoint && storage.region && storage.bucket && storage.accessKeyId && storage.secretAccessKey && storage.publicBaseUrl);
}

function resolveFallbackGateway(): GatewayMediaConfig | null {
    const channels = useConfigStore.getState().config.channels;
    for (const channel of channels) {
        if (!channel.baseUrl) continue;
        const group = channel.groups.find((item) => item.apiKey);
        if (group?.apiKey) return { baseUrl: channel.baseUrl, apiKey: group.apiKey };
    }
    return null;
}

export async function toPublicMediaUrl(source: string | Blob, signal?: AbortSignal, gateway?: Partial<GatewayMediaConfig>) {
    if (typeof source === "string" && isPublicMediaUrl(source)) return source;
    await workspaceConfigWrites.flush();
    const readBlob = async (input: string | Blob) => {
        if (input instanceof Blob) return input;
        const response = await fetch(network.url(input), { signal });
        if (!response.ok) throw new Error("SCRIPT_REFERENCE_READ_FAILED");
        return response.blob();
    };
    if (hasConfiguredObjectStorage()) {
        return uploadPublicMedia(source, useWorkspaceConfigStore.getState().objectStorage, readBlob, network.url, signal);
    }
    const targetGateway = gateway?.baseUrl && gateway?.apiKey ? { baseUrl: gateway.baseUrl, apiKey: gateway.apiKey } : resolveFallbackGateway();
    if (targetGateway) {
        return uploadGatewayMedia(source, targetGateway, readBlob, network.url, signal);
    }
    return uploadPublicMedia(source, useWorkspaceConfigStore.getState().objectStorage, readBlob, network.url, signal);
}
