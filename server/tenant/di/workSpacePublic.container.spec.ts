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

import {workSpacePublicService} from './workSpacePublic.container';

// C2 Rule C — signup ส่ง tx ของตัวเองเข้ามา ต้องเขียนผ่าน tx นั้น (atomic กับ provisioning ส่วนอื่น) ไม่ใช่ top-level prisma
// ดู docs/fix/architecture/auth-cross-domain-public-services.md
describe('workSpacePublicService(client)', () => {
    it('Rule C: writes through the caller transaction client, not the top-level prisma', async () => {
        const tx = {workSpaces: {create: vi.fn().mockResolvedValue({id: 'ws-1'})}};
        await workSpacePublicService(tx as never).create({name: 'Default', description: 'Default', tenantId: 't1'});
        expect(tx.workSpaces.create).toHaveBeenCalledTimes(1);
    });
});
