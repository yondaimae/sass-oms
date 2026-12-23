import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('next/navigation', () => ({redirect: vi.fn()}));
vi.mock('@/server/users/infrastructure/actions/permissionList.action', () => ({permissionListAction: vi.fn()}));
vi.mock('@/server/order/infrastructure/actions/packingList.action', () => ({packingListAction: vi.fn()}));
vi.mock('./packing-page-client', () => ({PackingPageClient: () => null}));

import {redirect} from 'next/navigation';
import {permissionListAction} from '@/server/users/infrastructure/actions/permissionList.action';
import {packingListAction} from '@/server/order/infrastructure/actions/packingList.action';
import PackingPage from './page';

// B6 — /packing = แท็บ "แพ็ก" (SSR) · ไม่มี view_packing → หน้าตั้งค่าที่ role เปิดได้ · change_packing ส่งให้ client ซ่อน/แสดงปุ่ม
describe('PackingPage (/packing) — B6', () => {
    beforeEach(() => vi.clearAllMocks());

    it('มี view_packing → อ่านรายการฝั่ง server ไม่ redirect · canChange ตาม change_packing', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_packing'] as never);
        vi.mocked(packingListAction).mockResolvedValueOnce({orders: [], today: '2026-12-23'} as never);
        const element = await PackingPage() as { props: { canChange: boolean } };
        expect(redirect).not.toHaveBeenCalled();
        expect(packingListAction).toHaveBeenCalledWith({});
        expect(element.props.canChange).toBe(false);

        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_packing', 'change_packing'] as never);
        vi.mocked(packingListAction).mockResolvedValueOnce({orders: [], today: '2026-12-23'} as never);
        expect((await PackingPage() as { props: { canChange: boolean } }).props.canChange).toBe(true);
    });

    it('ไม่มี view_packing → หน้าตั้งค่าที่ role เปิดได้ ไม่อ่านรายการ', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_setting'] as never);
        await PackingPage();
        expect(redirect).toHaveBeenCalledWith('/settings/information');
        expect(packingListAction).not.toHaveBeenCalled();
    });
});
