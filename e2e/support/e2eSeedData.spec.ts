import {describe, expect, it} from 'vitest';
import {E2E_PAYMENT_METHOD} from '../../prisma/e2eWorkspace.constants';
import {PaymentMethodEntity} from '@/server/billing/domain/entities/paymentMethod.entity';
import {PaymentMethodSchema} from '@/server/billing/applications/dto/paymentMethod.dto';

// ข้อมูลที่ prisma/seed-e2e-workspace.ts ใส่ตรงเข้า DB ข้ามฟอร์มของแอป — ต้องผ่านกติกาเดียวกัน ไม่งั้นหน้า list ล้มทั้งหน้า
// ดู docs/fix/logger/digest-noise-not-signed-in-and-e2e-payment.md, docs/fix/billing/payment-method-qr-rules.md
describe('E2E seed data', () => {
    it('Rule D: the seeded payment method satisfies the app’s own rules', () => {
        expect(['PROMPTPAY_QR', 'BANK_TRANSFER']).toContain(E2E_PAYMENT_METHOD?.type);
        expect(() => PaymentMethodEntity.create({...E2E_PAYMENT_METHOD, isActive: true, sortOrder: 0})).not.toThrow();
        expect(PaymentMethodSchema.safeParse(E2E_PAYMENT_METHOD).success).toBe(true);
    });

    it('Rule D: a bank transfer seed without a QR payload is what the app rejects', () => {
        expect(PaymentMethodSchema.safeParse({...E2E_PAYMENT_METHOD, qrPayload: null}).success).toBe(false);
    });
});
