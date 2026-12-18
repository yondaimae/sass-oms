import {AsyncLocalStorage} from 'async_hooks';

// trace/audit context ของ request (AsyncLocalStorage) — แยกจาก withTrace.ts เพราะไฟล์นั้น import 'next/navigation' ซึ่ง resolve ได้เฉพาะใน
// runtime ของ Next แต่ไฟล์นี้ถูกโหลดนอก Next ด้วย (Public Service, prisma.ts → script tsx, E2E setup) — ห้าม import Next ที่นี่
// (architecture/withTraceImports.spec.ts) ดู docs/fix/security/g6-unexpected-error-message.md

export interface TraceContext {
    traceId: string;
    ip?: string;
    userAgent?: string;
    actorId?: string;
    workSpaceId?: string;
    // phase 2 — สำหรับ audit/trace เท่านั้น orchestrator ห้ามอ่านข้อมูลธุรกิจจาก ALS (รับผ่าน command)
    tenantId?: string;
}

// 1. สร้าง Store กลาง (ทำเป็น Singleton)
export const traceStore = new AsyncLocalStorage<TraceContext>();

/**
 * เรียกจาก getAuthorizedActionContext() หลัง resolve ip/userAgent/actorId เสร็จ
 * เพื่อให้ cross-domain UseCase ที่ถูกเรียกซ้อนอยู่ลึกอ่านค่าเหล่านี้ผ่าน getAuditContext() ได้
 * โดยไม่ต้องรับเป็นพารามิเตอร์ตรงๆ
 */
export function setAuditContext(partial: Pick<TraceContext, 'ip' | 'userAgent' | 'actorId' | 'workSpaceId' | 'tenantId'>): void {
    const store = traceStore.getStore();
    if (!store) return;
    Object.assign(store, partial);
}

/**
 * อ่าน traceId/audit context จาก ALS — ใช้ใน Public Service ที่ถูกเรียกข้าม domain
 * (ไม่มี traceId/audit ส่งมาเป็นพารามิเตอร์ตรงๆ)
 */
export function getAuditContext(): {traceId?: string; audit?: {ip: string; userAgent: string; actorId?: string; workSpaceId?: string}} {
    const store = traceStore.getStore();
    if (!store) return {};
    const {traceId, ip, userAgent, actorId, workSpaceId} = store;
    if (ip === undefined || userAgent === undefined) return {traceId};
    return {traceId, audit: {ip, userAgent, actorId, workSpaceId}};
}
