// prod-like local E2E เท่านั้น — บอกว่า response มาจาก replica ไหน (web-1/web-2) ให้ E2E ยืนยันว่า reload ถึงทั้ง 2 ตัวจริง
// ค่าเริ่มต้นปิด: เปิดเมื่อ EXPOSE_REPLICA_HEADER เป็น "1" เท่านั้น (ตั้งใน docker-compose.prodlike.yml) — production ไม่ตั้ง
// (architecture/prodlikeParity.spec.ts) จึงไม่เปิดเผยชื่อ container ดู docs/feature/ops/prodlike-e2e-release-gate.md
export const REPLICA_HEADER = 'X-Served-By';

export function withReplicaHeader<T extends { headers: Headers }>(response: T, env: NodeJS.ProcessEnv = process.env): T {
    if (env.EXPOSE_REPLICA_HEADER === '1') {
        response.headers.set(REPLICA_HEADER, env.REPLICA_NAME || 'unknown');
    }
    return response;
}
