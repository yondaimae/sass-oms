// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE, TenantPlanPurchaseReviewListSchema} from '@/server/tenant/applications/dto/tenantPlanPurchaseReview.dto';

vi.mock('@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseList.action', () => ({adminTenantPlanPurchaseListAction: vi.fn()}));
vi.mock('./plan-purchases-page-client', () => ({PlanPurchasesPageClient: () => null}));

import {adminTenantPlanPurchaseListAction} from '@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseList.action';
import AdminPlanPurchasesPage from './page';

const element = async (params: {status?: string; page?: string}) => AdminPlanPurchasesPage({searchParams: Promise.resolve(params)});

describe('AdminPlanPurchasesPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(adminTenantPlanPurchaseListAction).mockResolvedValue({items: [], total: 0});
    });

    it('queries the first page of PENDING purchases with a query the list schema accepts', async () => {
        await element({});

        const query = vi.mocked(adminTenantPlanPurchaseListAction).mock.calls[0][0];
        expect(query).toEqual({status: 'PENDING', skip: 0, take: TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE});
        expect(TenantPlanPurchaseReviewListSchema.safeParse(query).success).toBe(true);
    });

    it('turns ?page= into the right skip', async () => {
        await element({status: 'APPROVED', page: '3'});
        expect(vi.mocked(adminTenantPlanPurchaseListAction).mock.calls[0][0]).toEqual({
            status: 'APPROVED', skip: 2 * TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE, take: TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE,
        });
    });

    it('APP-18: ?status=AWAITING_PAYMENT lists unpaid orders with a query the list schema accepts', async () => {
        await element({status: 'AWAITING_PAYMENT'});

        const query = vi.mocked(adminTenantPlanPurchaseListAction).mock.calls[0][0];
        expect(query).toEqual({status: 'AWAITING_PAYMENT', skip: 0, take: TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE});
        expect(TenantPlanPurchaseReviewListSchema.safeParse(query).success).toBe(true);
    });

    it('falls back to PENDING page 1 for a junk status or page', async () => {
        await element({status: 'DROP TABLE', page: '-5'});
        expect(vi.mocked(adminTenantPlanPurchaseListAction).mock.calls[0][0]).toEqual({
            status: 'PENDING', skip: 0, take: TENANT_PLAN_PURCHASE_REVIEW_PAGE_SIZE,
        });
    });

    it('hands a list error to the client as loadError instead of crashing', async () => {
        vi.mocked(adminTenantPlanPurchaseListAction).mockResolvedValue({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});
        const tree = await element({});
        expect(tree.props).toMatchObject({loadError: 'boom', initialData: {items: [], total: 0}});
    });

    // บั๊กจริง: page.tsx เป็น Server Component — export ที่ไม่ใช่ component จากไฟล์ "use client" (เช่น ค่าคงที่) ถูก Next แปลงเป็น
    // client reference ไม่ใช่ค่าจริง ทำให้ take/skip กลายเป็นขยะและ zod ตอบ "Validation error" (vitest ไม่มี boundary นี้ จึงต้องเช็คที่ source)
    it('only imports the component (never plain values) from the "use client" module', () => {
        const source = readFileSync(join(__dirname, 'page.tsx'), 'utf-8');
        const importFromClient = source.match(/import\s*\{([^}]*)\}\s*from\s*["']\.\/plan-purchases-page-client["']/);
        expect(importFromClient).not.toBeNull();
        const names = importFromClient![1].split(',').map((n) => n.trim()).filter(Boolean);
        expect(names).toEqual(['PlanPurchasesPageClient']);
    });

    it('opens the owner-canceled purchases from ?status=CANCELED', async () => {
        await element({status: 'CANCELED'});
        const query = vi.mocked(adminTenantPlanPurchaseListAction).mock.calls[0][0];
        expect(query).toMatchObject({status: 'CANCELED', skip: 0});
        expect(TenantPlanPurchaseReviewListSchema.safeParse(query).success).toBe(true);
    });
});
