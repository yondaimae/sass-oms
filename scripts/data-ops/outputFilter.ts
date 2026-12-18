// ตัดบรรทัด prisma:query (server/share/libs/prisma.ts เปิด log query ไว้เสมอ) ออกจาก output ของสคริปต์ — ดู
// docs/feature/ops/data-script-runner.md Rule F — รวม chunk เป็นบรรทัดก่อนตัดสิน (chunk ไม่ตรงขอบบรรทัด)
const NOISE = /^prisma:query\b/;

export function createLineFilter(write: (text: string) => void) {
    let buffer = "";
    const emit = (line: string, newline: boolean) => {
        if (!NOISE.test(line)) write(newline ? `${line}\n` : line);
    };
    return {
        push(chunk: string) {
            buffer += chunk;
            let index: number;
            while ((index = buffer.indexOf("\n")) !== -1) {
                emit(buffer.slice(0, index), true);
                buffer = buffer.slice(index + 1);
            }
        },
        end() {
            if (buffer) emit(buffer, false);
            buffer = "";
        },
    };
}
