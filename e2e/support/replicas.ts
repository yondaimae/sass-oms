import {expect, Page, Response, test} from '@playwright/test';
import {DocumentHop, finalReplica, missingReplicasMessage, ReplicaScope, replicasSeen, shouldKeepVisiting, VisitRecord} from './replicaTracking';

// prod-like E2E — นับว่าแต่ละ request ไปตกที่ replica ไหน (header X-Served-By มีเฉพาะ profile prod-like ดู
// docs/feature/ops/prodlike-e2e-release-gate.md) และสลับ replica ระหว่าง reload ให้ครอบคลุมทั้ง web-1/web-2
// image ที่ไม่มี header (เช่น REF=develop) ยังรันได้ — นับไม่ได้ จึงสลับด้วย parity แทน และ assert เฉพาะเมื่อ PRODLIKE_EXPECT_REPLICA_HEADER=1
export const REPLICA_HEADER = 'x-served-by';
export const RELOADS = 10;
// โหลดก่อนเปลี่ยนค่า — ให้ทั้ง 2 replica อ่านค่าเดิมเข้า cache (ถ้ามี cache) ก่อน
export const WARM_UPS = 4;
// K20: ครบจำนวนขั้นต่ำแล้วยังเห็น replica เดียว → visit ต่อ (พร้อม shift) ได้ถึง cap นี้ก่อน fail — อยู่ใน timeout 180s ของ spec
export const WARM_UP_MAX = 12;
export const RELOAD_MAX = 14;

export const expectsReplicaHeader = () => process.env.PRODLIKE_EXPECT_REPLICA_HEADER === '1';

export interface Visit extends VisitRecord {
    response: Response;
    replica: string; // replica ของ document สุดท้าย (หน้าที่แสดง) หรือ '?' เมื่อไม่มี header
}

// ทุก document response ใน redirect chain ของ page.goto() — เดินย้อน redirectedFrom() แล้วเรียงตามลำดับ request
async function documentHops(response: Response): Promise<DocumentHop[]> {
    const hops: DocumentHop[] = [];
    let current: Response | null = response;
    while (current) {
        const {pathname, search} = new URL(current.url());
        hops.unshift({url: pathname + search, status: current.status(), replica: (await current.allHeaders())[REPLICA_HEADER] ?? '?'});
        const previous = current.request().redirectedFrom();
        current = previous ? await previous.response() : null;
    }
    return hops;
}

// scope: 'any-document' สำหรับ warm-up (replica ที่ตอบ redirect ก็อ่านสถานะแล้ว), 'final-document' สำหรับ reload (ต้อง render หน้าสุดท้ายทั้งคู่)
export class ReplicaTracker {
    readonly visits: Visit[] = [];

    constructor(readonly scope: ReplicaScope) {
    }

    get replicas(): Set<string> {
        return new Set(replicasSeen(this.visits, this.scope));
    }

    // เปิดหน้า (เต็มหน้า ไม่ใช่ soft navigation) แล้วเลื่อนรอบ round_robin ของ Caddy ให้ request ถัดไปไปอีก replica
    async visit(page: Page, path: string): Promise<Visit> {
        const response = await page.goto(path, {waitUntil: 'networkidle'});
        if (!response) throw new Error(`no response for ${path}`);
        const hops = await documentHops(response);
        const replica = finalReplica({hops});
        const previous = this.visits.at(-1)?.replica;
        const visit = {response, replica, hops};
        this.visits.push(visit);

        // หน้าเดียวยิง request ผ่าน Caddy หลายตัว (asset, RSC) — จำนวนคู่ทำให้ document ตกที่ replica เดิมทุกครั้งได้
        // เห็น replica เดิมซ้ำ (หรือไม่รู้ replica: ทุกครั้งที่สอง) = ยิง request เปล่า 1 ตัวเพื่อเลื่อนรอบ
        const shift = replica === '?' ? this.visits.length % 2 === 1 : replica === previous;
        if (shift) await page.request.get('/favicon.ico').catch(() => undefined);
        return visit;
    }

    // visit อย่างน้อย min ครั้ง (onVisit รันทุกครั้ง) แล้วไปต่อจนเห็นทั้ง 2 replica ตาม scope หรือถึง max — ไม่มี header = min ครั้งพอดี
    async visitUntilBoth(page: Page, path: string, onVisit: (visit: Visit, n: number) => Promise<void>, limits: {min: number; max: number}) {
        while (shouldKeepVisiting(this.visits, this.scope, {...limits, expectHeader: expectsReplicaHeader()})) {
            const visit = await this.visit(page, path);
            await onVisit(visit, this.visits.length);
        }
    }

    // ต้องเห็นทั้ง 2 replica ไม่งั้นผ่านเพราะโชคดีไปตัวเดียว (Rule ของทุก spec ใน e2e/prodlike/)
    expectBothReplicas(label: string) {
        const replicas = replicasSeen(this.visits, this.scope);
        const counts = new Map<string, number>();
        for (const {replica} of this.visits) counts.set(replica, (counts.get(replica) ?? 0) + 1);
        const served = [...counts].sort().map(([replica, n]) => `${replica}×${n}`).join(', ');
        const summary = `${label} (${this.scope}): ${this.visits.length} visits, final page ${served}`;
        test.info().annotations.push({type: 'replicas', description: summary});
        // reporter 'list' ไม่แสดง annotation — พิมพ์ไว้ให้เห็นใน output ของ make e2e-prodlike
        console.log(`[replicas] ${test.info().title} — ${summary}`);
        if (!expectsReplicaHeader()) {
            test.info().annotations.push({type: 'replicas', description: `${label}: header not expected (baseline image) — saw ${replicas.join(', ') || 'none'}`});
            return;
        }
        const problem = missingReplicasMessage(label, this.visits, this.scope);
        expect(problem, problem ?? undefined).toBeNull();
    }
}

// ผลของ reload ทีละครั้ง — fail ครั้งเดียวรายงานทุกครั้งที่ผิดพร้อม replica (ไม่หยุดที่ครั้งแรก)
export interface ReloadCheck {
    reload: number;
    replica: string;
    ok: boolean;
    detail: string;
}

export function expectAllReloadsOk(label: string, checks: ReloadCheck[]) {
    const wrong = checks.filter((check) => !check.ok);
    const summary = checks.map((check) => `#${check.reload} ${check.replica} ${check.ok ? 'ok' : 'WRONG'} (${check.detail})`).join('\n');
    test.info().annotations.push({type: label, description: `${checks.length - wrong.length}/${checks.length} reloads correct`});
    expect(wrong, `${label}: ${wrong.length}/${checks.length} reloads showed stale data\n${summary}`).toEqual([]);
}

// สลับ workspace ด้วย cookie เดียวกับ workspace switcher — getAuthorizedActionContext() อ่าน active_workspace_id
export const activeWorkspaceCookie = (workSpaceId: string, baseURL: string | undefined) =>
    ({name: 'active_workspace_id', value: workSpaceId, url: baseURL ?? 'https://localhost'});
