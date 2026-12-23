import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('next/navigation', () => ({redirect: vi.fn()}));
vi.mock('@/server/users/infrastructure/actions/permissionList.action', () => ({permissionListAction: vi.fn()}));
vi.mock('@/server/order/infrastructure/actions/orderPage.action', () => ({orderPageAction: vi.fn()}));
vi.mock('./order-page-client', () => ({OrderPageClient: () => null}));

import {redirect} from 'next/navigation';
import {permissionListAction} from '@/server/users/infrastructure/actions/permissionList.action';
import {orderPageAction} from '@/server/order/infrastructure/actions/orderPage.action';
import DashboardPage from './page';

// B4 — "/" = หน้ากรอกออเดอร์ (แทน redirect ไปหน้าตั้งค่าของ S2a) · ไม่มี view_order → หน้าตั้งค่าที่ role เปิดได้ (ไม่ติด access-denied)
describe('DashboardPage (/) — B4 กรอกออเดอร์', () => {
    beforeEach(() => vi.clearAllMocks());

    it('มี view_order → อ่านรายการค้างฝั่ง server (SSR) ไม่ redirect', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_order', 'view_setting'] as never);
        vi.mocked(orderPageAction).mockResolvedValueOnce({orders: [], options: {products: [], packTypes: [], presets: []}, today: '2026-12-20'} as never);
        const element = await DashboardPage({searchParams: Promise.resolve({})});
        expect(redirect).not.toHaveBeenCalled();
        expect(orderPageAction).toHaveBeenCalledWith({status: 'PENDING'});
        expect(element).toBeTruthy();
    });

    it('ตัวกรอง ?status=CANCELLED → อ่านรายการยกเลิกแล้ว', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_order'] as never);
        vi.mocked(orderPageAction).mockResolvedValueOnce({orders: [], options: {products: [], packTypes: [], presets: []}, today: '2026-12-20'} as never);
        await DashboardPage({searchParams: Promise.resolve({status: 'CANCELLED'})});
        expect(orderPageAction).toHaveBeenCalledWith({status: 'CANCELLED'});
    });

    it('ตัวกรอง ?status=DONE → อ่านรายการเสร็จแล้ว (B6b)', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_order'] as never);
        vi.mocked(orderPageAction).mockResolvedValueOnce({orders: [], options: {products: [], packTypes: [], presets: []}, today: '2026-12-20'} as never);
        await DashboardPage({searchParams: Promise.resolve({status: 'DONE'})});
        expect(orderPageAction).toHaveBeenCalledWith({status: 'DONE'});
    });

    it('ไม่มี view_order แต่มี view_setting → /settings/information', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_setting'] as never);
        await DashboardPage({searchParams: Promise.resolve({})});
        expect(redirect).toHaveBeenCalledWith('/settings/information');
        expect(orderPageAction).not.toHaveBeenCalled();
    });

    it('ไม่มีสิทธิ์ใดเลย (OPERATOR) / อ่านสิทธิ์พัง → /settings/profile', async () => {
        vi.mocked(permissionListAction).mockResolvedValueOnce({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'x'} as never);
        await DashboardPage({searchParams: Promise.resolve({})});
        expect(redirect).toHaveBeenCalledWith('/settings/profile');
    });
});
