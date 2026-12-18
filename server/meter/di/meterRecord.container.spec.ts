import {describe, it, expect, vi} from 'vitest';

// container สร้าง Prisma/Public Service จริง — mock ให้สร้างได้โดยไม่ต่อ DB
vi.mock('@/server/share/libs/prisma', () => ({prisma: {}}));
vi.mock('@/server/rooms/di/roomPublic.container', () => ({roomPublicService: () => ({})}));
vi.mock('@/server/billing/di/billingConfigPublic.container', () => ({billingConfigPublicService: () => ({})}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: class {}}));

import {meterRecordContainer} from './meterRecord.container';

// Rule F — ค่ามิเตอร์เขียนได้ทาง create (soft-replace) เท่านั้น ไม่มีทางแก้ทับแถวเดิมหรือลบทีละแถวจากหน้า meter
// (docs/fix/meter/meter-record-write-integrity.md)
describe('meterRecordContainer', () => {
    it('does not expose an in-place meter record update use case', () => {
        expect(meterRecordContainer()).not.toHaveProperty('meterRecordUpdateUseCase');
    });

    it('does not expose a meter record delete use case', () => {
        expect(meterRecordContainer()).not.toHaveProperty('meterRecordDeleteUseCase');
    });

    it('still exposes create and list', () => {
        const container = meterRecordContainer();
        expect(container).toHaveProperty('meterRecordCreateUseCase');
        expect(container).toHaveProperty('meterRecordListUseCase');
    });
});
