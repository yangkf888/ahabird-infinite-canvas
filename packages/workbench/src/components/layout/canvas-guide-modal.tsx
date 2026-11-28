import { useRef, type CSSProperties } from "react";
import { Dialog } from "radix-ui";
import { BookOpen, CloudUpload, Database, KeyRound, ShieldCheck, Sparkles, X } from "lucide-react";

type CanvasGuideModalProps = {
    className?: string;
    style?: CSSProperties;
};

const guideSections = [
    {
        icon: ShieldCheck,
        title: "纯本地 Web 画布与隐私安全",
        items: [
            "本画布为 AhaBird 提供的纯前端本地 Web 无限画布，画布作品、节点排版、提示词与对话记录均仅保存在您当前设备浏览器的本地存储（IndexedDB）中。",
            "您的画布内容、个人密钥与创作记录不会上传或保存在画布服务器中；所有模型请求均由您的浏览器直接发往 AhaBird API 中转站。",
        ],
    },
    {
        icon: KeyRound,
        title: "API Key 保存与自动绑定模型",
        items: [
            "从 AhaBird 主站授权跳转后，所选 API Key 会持久化保存在当前浏览器的本地 IndexedDB 中，并自动同步拉取该密钥可用的全部模型。",
            "之后刷新页面或关闭浏览器重新打开画布，无需再次绑定密钥；您也可随时在右上角「设置 → 渠道」中查看模型、切换调用协议或更换密钥。",
        ],
    },
    {
        icon: Database,
        title: "关闭浏览器会不会丢失？",
        items: [
            "正常刷新页面、关闭标签页或重启电脑后，画布上的节点、作品与密钥都会保留，不会消失。",
            "数据仅存于当前电脑当前浏览器，暂不跨设备云同步；若手动清理浏览器站点数据或使用无痕模式，本地数据会被清空。重要作品建议定期通过左上角菜单导出备份。",
        ],
    },
    {
        icon: CloudUpload,
        title: "素材上传与生成结果保存时效（重要）",
        items: [
            "参考素材上传：拖入或连线的本地参考图、视频、音频，画布会自动通过 AhaBird 临时上传接口转为临时公网链接供模型读取（上传素材在服务端保留 1 小时，到期自动清理）；您也可以在「设置 → 对象存储」填写自己的 S3 / OSS / R2 存储桶。",
            "生成结果下载：中转站返回的生成图片与视频直链有效期为 12 小时。画布会在任务完成后自动把图片和视频原文件下载并转存到您浏览器的本地缓存中，因此直链过期后仍可在画布内正常浏览和播放；如遇个别第三方外链因跨域限制未能转存，请在 12 小时内及时下载保存。",
        ],
    },
    {
        icon: Sparkles,
        title: "使用提示",
        items: [
            "支持文本对话、文生图、图生图、文生视频、图生视频（首尾帧 / 多图 / 音视频参考）及右侧 Agent 协同创作。",
            "若部分模型需要切换特定原生协议（如 Seedance、万相、Gemini、Kling 等），可在「设置 → 渠道」中对应模型右侧点击切换调用方式。",
        ],
    },
] as const;

export function CanvasGuideModal({ className, style }: CanvasGuideModalProps) {
    const trigger = useRef<HTMLButtonElement>(null);

    return (
        <Dialog.Root>
            <Dialog.Trigger asChild>
                <button
                    ref={trigger}
                    type="button"
                    title="画布使用说明"
                    aria-label="画布使用说明"
                    style={style}
                    className={className}
                >
                    <BookOpen aria-hidden className="size-4" />
                </button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-[1000] bg-black/45" />
                <Dialog.Content
                    aria-describedby={undefined}
                    onOpenAutoFocus={(event) => {
                        if (trigger.current?.matches(":focus-visible") && event.currentTarget instanceof HTMLElement) {
                            event.preventDefault();
                            event.currentTarget.focus({ preventScroll: true });
                        }
                    }}
                    className="workbench-dialog fixed left-1/2 top-1/2 z-[1000] flex max-h-[calc(100dvh_-_24px)] w-[calc(100%_-_16px)] max-w-[680px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[12px] bg-(--workbench-elevated-panel) px-6 py-5 text-(--workbench-elevated-text) outline-none focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-primary"
                >
                    <Dialog.Close aria-label="关闭" className="absolute right-3 top-3 grid size-8 cursor-pointer place-items-center rounded text-current/50 transition hover:bg-muted hover:text-current">
                        <X aria-hidden className="size-5" />
                    </Dialog.Close>
                    <Dialog.Title className="mb-1 shrink-0 text-base font-semibold leading-6">
                        AhaBird 灵光画布 · 使用与数据说明
                    </Dialog.Title>
                    <p className="mb-4 shrink-0 text-xs text-stone-500 dark:text-stone-400">
                        请在使用前了解密钥保存、隐私安全、本地持久化及中转站素材/结果链接的时效机制。
                    </p>
                    <div role="region" aria-label="画布使用说明内容" tabIndex={0} className="min-h-0 max-h-[65vh] space-y-3 overflow-y-auto pr-1">
                        {guideSections.map((section) => {
                            const Icon = section.icon;
                            return (
                                <section key={section.title} className="rounded-xl border border-stone-200/80 bg-stone-50/60 p-3.5 dark:border-stone-800 dark:bg-stone-900/40">
                                    <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                                        <Icon aria-hidden className="size-4 shrink-0 text-stone-600 dark:text-stone-300" />
                                        <span>{section.title}</span>
                                    </h3>
                                    <ul className="m-0 mt-2 space-y-1.5 pl-5 text-xs leading-5 text-stone-600 dark:text-stone-300">
                                        {section.items.map((item) => (
                                            <li key={item}>{item}</li>
                                        ))}
                                    </ul>
                                </section>
                            );
                        })}
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
