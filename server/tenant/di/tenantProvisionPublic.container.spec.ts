import {describe, it, expect, vi} from 'vitest';

// WinstonLogger มี PrismaTransport ที่เขียน AuditLog ด้วย top-level prisma — ตัดออกให้ test ไม่แตะ DB
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({
    WinstonLogger: class {
        info = vi.fn();
        error = vi.fn();
        warn = vi.fn();
        debug = vi.fn();
    },
}));

import {tenantProvisionPublicService} from './tenantProvisionPublic.container';

// C2 Rule C — signup ส่ง tx ของตัวเองเข้ามา ต้องเขียนผ่าน tx นั้น (atomic กับ provisioning ส่วนอื่น) ไม่ใช่ top-level prisma
// ดู docs/fix/architecture/auth-cross-domain-public-services.md
describe('tenantProvisionPublicService(client)', () => {
    it('Rule C: writes through the caller transaction client, not the top-level prisma', async () => {
        const tx = {tenant: {create: vi.fn().mockResolvedValue({id: 't1'})}};
        await tenantProvisionPublicService(tx as never).create({name: 'Default', planId: 'FreeTrial', status: 'TRIALING', trialEndsAt: null});
        expect(tx.tenant.create).toHaveBeenCalledTimes(1);
    });
});
