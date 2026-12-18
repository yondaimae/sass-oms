// logic ล้วนของ ReplicaTracker (ไม่ import Playwright — unit test ได้ใน e2e/support/replicaTracking.spec.ts)
// K20: visit ที่มี redirect ต้องนับทุก document ใน chain ไม่งั้น round_robin ทำให้ document สุดท้ายตกที่ replica เดิมทุกครั้ง
// ดู docs/fix/e2e/prodlike-replica-tracker-redirects.md

export const BOTH_REPLICAS = ['web-1', 'web-2'];

// 1 document response ใน redirect chain — replica '?' = ไม่มี header (baseline image)
export interface DocumentHop {
    url: string;
    status: number;
    replica: string;
}

// hops เรียงตามลำดับ request ตัวสุดท้าย = หน้าที่แสดงจริง
export interface VisitRecord {
    hops: DocumentHop[];
}

// any-document: warm-up — ทุก replica ที่ตอบ document ใน chain อ่านสถานะ/ค่าเข้า cache แล้ว
// final-document: reload — ต้องพิสูจน์ว่าทั้ง 2 replica render หน้าสุดท้าย
export type ReplicaScope = 'any-document' | 'final-document';

export const finalReplica = (visit: VisitRecord): string => visit.hops.at(-1)?.replica ?? '?';

export function replicasSeen(visits: VisitRecord[], scope: ReplicaScope): string[] {
    const replicas = visits.flatMap((visit) => scope === 'final-document' ? [finalReplica(visit)] : visit.hops.map((h) => h.replica));
    return [...new Set(replicas.filter((replica) => replica !== '?'))].sort();
}

const hasBoth = (visits: VisitRecord[], scope: ReplicaScope) => {
    const seen = replicasSeen(visits, scope);
    return BOTH_REPLICAS.every((replica) => seen.includes(replica));
};

export interface VisitLimits {
    min: number;
    max: number;
    expectHeader: boolean;
}

// ครบ min เสมอ (check ของ spec ต้องรันอย่างน้อยเท่าเดิม) แล้วไปต่อเฉพาะเมื่อยังไม่เห็นทั้ง 2 replica และยังไม่ถึง max
export function shouldKeepVisiting(visits: VisitRecord[], scope: ReplicaScope, {min, max, expectHeader}: VisitLimits): boolean {
    if (visits.length < min) return true;
    if (!expectHeader || visits.length >= max) return false;
    return !hasBoth(visits, scope);
}

export const describeVisits = (visits: VisitRecord[]): string =>
    visits.map((visit, i) => `#${i + 1} ${visit.hops.map((h) => `${h.url} ${h.status} ${h.replica}`).join(' → ')}`).join('\n');

// null = เห็นทั้ง 2 replica; ไม่งั้นข้อความที่บอก replica ของทุก request ทุก visit
export function missingReplicasMessage(label: string, visits: VisitRecord[], scope: ReplicaScope): string | null {
    if (hasBoth(visits, scope)) return null;
    const seen = replicasSeen(visits, scope);
    return `${label}: requests must reach both web-1 and web-2 (${scope}) — saw ${seen.join(', ') || 'none'} after ${visits.length} visits\n`
        + describeVisits(visits);
}
