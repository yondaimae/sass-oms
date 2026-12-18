// แจ้ง tab อื่นใน browser เดียวกันว่าสลับ workspace แล้ว (cookie active_workspace_id ก็แชร์เฉพาะใน browser เดียวกันพอดี)
// เบราว์เซอร์ที่ไม่มี BroadcastChannel → ไม่ทำอะไร (WorkspaceTabGuard ยังตรวจตอน tab กลับมาเห็นอีกทาง)
// ดู docs/fix/workspace/multi-tab-workspace-guard.md
const CHANNEL_NAME = 'codenormal-active-workspace';

const openChannel = (): BroadcastChannel | null =>
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);

export function announceActiveWorkspace(workspaceId: string): void {
    const channel = openChannel();
    if (!channel) return;
    channel.postMessage({workspaceId});
    channel.close();
}

// คืนฟังก์ชันยกเลิกการฟัง
export function subscribeActiveWorkspace(listener: (workspaceId: string) => void): () => void {
    const channel = openChannel();
    if (!channel) return () => undefined;
    channel.onmessage = (event: MessageEvent<{ workspaceId?: unknown }>) => {
        if (typeof event.data?.workspaceId === 'string') listener(event.data.workspaceId);
    };
    return () => channel.close();
}
