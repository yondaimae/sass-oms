import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('next/navigation', () => ({redirect: vi.fn()}));
vi.mock('@/server/users/infrastructure/actions/permissionList.action', () => ({permissionListAction: vi.fn()}));
vi.mock('@/server/order/infrastructure/actions/productionSummary.action', () => ({productionSummaryAction: vi.fn()}));
vi.mock('./production-page-client', () => ({ProductionPageClient: () => null}));

import {redirect} from 'next/navigation';
import {permissionListAction} from '@/server/users/infrastructure/actions/permissionList.action';
import {productionSummaryAction} from '@/server/order/infrastructure/actions/productionSummary.action';
import ProductionPage from './page';

// B5 — /production = แท็บ "ทำ" (SSR) · ไม่มี view_production → หน้าตั้งค่าที่ role เปิดได้ (ไม่ติด access-denied)
const SUMMARY = {date: '2026-12-24', today: '2026-12-20', window: {from: '2026-12-20', to: '2026-12-26'}, doughs: [], days: [], week: {orderCount: 0, totalBalls: 0, groups: []}, later: null, overdue: null};

describe('ProductionPage (/production) — B5', () => {
    beforeEach(() => vi.clearAllMocks());

    it('มี view_production → อ่านยอดของวันจาก ?date= ฝั่ง server ไม่ redirect', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_production'] as never);
        vi.mocked(productionSummaryAction).mockResolvedValueOnce(SUMMARY as never);
        const element = await ProductionPage({searchParams: Promise.resolve({date: '2026-12-24'})});
        expect(redirect).not.toHaveBeenCalled();
        expect(productionSummaryAction).toHaveBeenCalledWith({date: '2026-12-24'});
        expect(element).toBeTruthy();
    });

    it('ไม่ส่งวันที่ → ส่ง undefined ให้ server ใช้วันนี้ตามเวลาไทย', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_production'] as never);
        vi.mocked(productionSummaryAction).mockResolvedValueOnce(SUMMARY as never);
        await ProductionPage({searchParams: Promise.resolve({})});
        expect(productionSummaryAction).toHaveBeenCalledWith({date: undefined});
    });

    it('ไม่มี view_production → หน้าตั้งค่าที่ role เปิดได้', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_setting'] as never);
        await ProductionPage({searchParams: Promise.resolve({})});
        expect(redirect).toHaveBeenCalledWith('/settings/information');
        expect(productionSummaryAction).not.toHaveBeenCalled();
    });
});
