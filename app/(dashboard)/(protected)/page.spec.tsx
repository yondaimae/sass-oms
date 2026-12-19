import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('next/navigation', () => ({redirect: vi.fn()}));

import {redirect} from 'next/navigation';
import DashboardPage from './page';

// S2a — แดชบอร์ดหอถูกลบ: "/" พาไป /settings ชั่วคราว จนกว่า B4 จะมีหน้ากรอกออเดอร์
// (docs/feature/bakery/S2a-remove-dorm-business-code.md)
describe('DashboardPage (/)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule E: / หลังล็อกอิน → /settings', async () => {
        await DashboardPage();
        expect(redirect).toHaveBeenCalledWith('/settings');
    });
});
