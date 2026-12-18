import {describe, it, expect, vi} from 'vitest';

vi.mock('server-only', () => ({}));

import {roomSchema, RequestListRoomSchema} from '@/server/rooms/applications/dto/room.dto';
import {SlipCreateSchema} from '@/server/billing/applications/dto/slip.dto';
import {InvoiceBatchCreateSchema} from '@/server/billing/applications/dto/invoiceBatch.dto';
import {PaymentMethodSchema} from '@/server/billing/applications/dto/paymentMethod.dto';
import {AdjustmentSchema} from '@/server/billing/applications/dto/adjustment.dto';
import {UtilitySettingSchema} from '@/server/billing/applications/dto/utilitySetting.dto';
import {signUpEmailSchema} from '@/server/auth/applications/dto/signup.dto';
import {PasswordChangeSchema} from '@/server/auth/applications/dto/passwordChange.dto';
import {RequestListSchema} from '@/server/share/zod/schema';
import {mapErrorToResponse} from '@/server/share/libs/error-mapper';
import {MessageKeyMap} from '@/messages';
import {z} from 'zod';

// สัญญาของ validation ที่ระบบพึ่ง (i18n key, การแปลงตัวเลข, default, กติกาข้าม field) — เขียนให้ผ่านบน zod 3 ก่อนอัปเกรด แล้วต้องผ่านเหมือนเดิม
// บน zod 4 ดู docs/fix/security/zod-4-migration.md
type Parsable = { safeParse: (input: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } };

const messageAt = (schema: Parsable, input: unknown, path: string) => {
    const result = schema.safeParse(input);
    expect(result.success, `expected ${path} to fail`).toBe(false);
    return result.error!.issues.find((issue) => issue.path.join('.') === path)?.message;
};

const validSlip = {invoiceId: 'inv-1', amount: '1500', paymentDate: '2026-10-01', slipPath: 'payments/ws-1/a.png'};
const validAdjustment = {roomId: 'room-1', name: 'ส่วนลด', amount: '100', type: 'DISCOUNT', startMonth: '2026-01', endMonth: '2026-03'};
const strongPassword = 'Secret#123';

describe('zod contract', () => {
    describe('Rule A: validation messages stay the i18n keys the UI translates', () => {
        it('reports the required key for an empty room name', () => {
            expect(messageAt(roomSchema, {name: '  ', baseRent: 3000}, 'name')).toBe(MessageKeyMap.validate.required);
        });

        it('reports the required key for a missing slip path', () => {
            expect(messageAt(SlipCreateSchema, {...validSlip, slipPath: ''}, 'slipPath')).toBe(MessageKeyMap.validate.required);
        });

        it('reports the invalid-email key for a malformed sign-up email', () => {
            const input = {email: 'not-an-email', firstName: 'A', lastName: 'B', password: strongPassword, confirmPassword: strongPassword};
            expect(messageAt(signUpEmailSchema, input, 'email')).toBe(MessageKeyMap.validate.invalidEmail);
        });

        it.each([
            [{type: 'PROMPTPAY_QR', label: 'QR'}, 'promptPayId'],
            [{type: 'BANK_TRANSFER', label: 'Bank', bankName: 'KBank', accountNumber: '123'}, 'qrPayload'],
            [{type: 'BANK_TRANSFER', label: 'Bank', accountNumber: '123'}, 'bankName'],
            [{type: 'BANK_TRANSFER', label: 'Bank', bankName: 'KBank'}, 'accountNumber'],
        ])('reports the required key from the payment method cross-field check (%o → %s)', (input, path) => {
            expect(messageAt(PaymentMethodSchema, input, path)).toBe('validate.required');
        });

        it('reports the required key for a missing utility type', () => {
            expect(messageAt(UtilitySettingSchema, {unitPrice: 8}, 'type')).toBe(MessageKeyMap.validate.required);
        });

        it('reports the positive-amount key for a zero adjustment amount', () => {
            expect(messageAt(AdjustmentSchema, {...validAdjustment, amount: '0'}, 'amount')).toBe(MessageKeyMap.validate.amountIsPositive);
        });
    });

    describe('Rule B: money and meter values from forms convert to numbers', () => {
        it('coerces a decimal string amount to a number', () => {
            expect(SlipCreateSchema.parse({...validSlip, amount: '12.5'}).amount).toBe(12.5);
            expect(roomSchema.parse({name: 'A101', baseRent: '3500.75'}).baseRent).toBe(3500.75);
        });

        it.each(['abc', '0', '-5'])('rejects slip amount %j', (amount) => {
            expect(SlipCreateSchema.safeParse({...validSlip, amount}).success).toBe(false);
        });

        // BR-60 — หน้าเว็บส่งแค่เดือน/ปี server คำนวณวันของรอบเอง (ไม่มี schema ที่รับวันของรอบจาก client แล้ว)
        it('coerces billing cycle month numbers', () => {
            const parsed = InvoiceBatchCreateSchema.parse({cycleMonth: '10', cycleYear: '2026', roomIds: ['room-1']});
            expect(parsed.cycleMonth).toBe(10);
            expect(parsed.cycleYear).toBe(2026);
        });

        it('rejects a billing cycle month outside 1-12', () => {
            expect(InvoiceBatchCreateSchema.safeParse({cycleMonth: '13', cycleYear: '2026', roomIds: ['room-1']}).success).toBe(false);
        });
    });

    describe('Rule C: list request defaults are filled in', () => {
        it('fills skip, take and sort order when the client omits them', () => {
            const schema = RequestListSchema(z.object({workSpaceId: z.string().min(1)}));
            const parsed = schema.parse({filter: {workSpaceId: 'ws-1'}, sort: [{}]});
            expect(parsed).toMatchObject({skip: 0, take: 1, sort: [{field: 'id', order: 'DESC'}]});
        });
    });

    describe('Rule D: cross-field rules report on the same field', () => {
        it('reports a mismatched confirmPassword on confirmPassword', () => {
            const input = {currentPassword: strongPassword, newPassword: strongPassword, confirmPassword: 'Other#1234'};
            expect(messageAt(PasswordChangeSchema, input, 'confirmPassword')).toBe(MessageKeyMap.validate.invalidPasswordAndConfirmPassword);
        });

        it('reports an adjustment whose start month is after its end month on endMonth', () => {
            expect(messageAt(AdjustmentSchema, {...validAdjustment, startMonth: '2026-05', endMonth: '2026-01'}, 'endMonth'))
                .toBe(MessageKeyMap.validate.adjustmentPeriodInvalid);
        });

        it('defaults an open-ended adjustment to 9999-12', () => {
            const {endMonth: _endMonth, ...withoutEnd} = validAdjustment;
            expect(AdjustmentSchema.parse(withoutEnd).endMonth).toBe('9999-12');
        });
    });

    describe('Rule F: real-world emails are accepted at sign-up', () => {
        it.each(['a@example.com', 'first.last+tag@sub.example.co.th', 'x_y-z@example.io', 'UPPER@Example.COM'])('accepts %s', (email) => {
            const result = signUpEmailSchema.safeParse({email, firstName: 'A', lastName: 'B', password: strongPassword, confirmPassword: strongPassword});
            expect(result.success).toBe(true);
        });
    });

    // เปลี่ยนโดยตั้งใจตอนย้ายไป zod 4 — zod 3 ไม่เคยใช้ required_error กับ coerce (undefined กลายเป็น NaN/Invalid Date ก่อน จึงได้ข้อความ
    // อังกฤษตั้งต้น) และรับ Infinity จากตัวเลขที่ล้น ดู docs/fix/security/zod-4-migration.md
    describe('zod 4 behavior changes (intended)', () => {
        it('reports the required key for a missing slip amount and payment date', () => {
            const {amount: _amount, paymentDate: _paymentDate, ...withoutBoth} = validSlip;
            expect(messageAt(SlipCreateSchema, withoutBoth, 'amount')).toBe(MessageKeyMap.validate.required);
            expect(messageAt(SlipCreateSchema, withoutBoth, 'paymentDate')).toBe(MessageKeyMap.validate.required);
        });

        it('rejects Infinity from an overflowing numeric string', () => {
            expect(SlipCreateSchema.safeParse({...validSlip, amount: '1e999'}).success).toBe(false);
        });

        it('keeps the default message (not the required key) for an unknown utility type', () => {
            expect(messageAt(UtilitySettingSchema, {type: 'GAS', unitPrice: 8}, 'type')).not.toBe(MessageKeyMap.validate.required);
        });
    });

    describe('Rule G: a ZodError from a real schema maps to VALIDATION_ERROR', () => {
        it('maps an error thrown by parseAsync with its issues', async () => {
            const error = await roomSchema.parseAsync({name: '', baseRent: 1}).catch((e: unknown) => e);
            expect(mapErrorToResponse(error, 't-1')).toMatchObject({
                success: false, code: 'VALIDATION_ERROR', statusCode: 400,
                issues: [expect.objectContaining({path: ['name'], message: MessageKeyMap.validate.required})],
            });
        });
    });

    // list repository spread filter ลง Prisma where ตรงๆ (`{...filter}`) — z.object ต้องตัด key ที่ไม่รู้จักทิ้งเสมอ ไม่งั้น client
    // ใส่ operator ของ Prisma (OR/NOT/relation) ลง filter แล้วหลุด workSpaceId scope ได้ — ถ้า zod เปลี่ยน default ข้อนี้ต้อง fail
    describe('Rule: unknown keys are stripped (list filter scope depends on it)', () => {
        it('strips unknown filter keys a client could use to widen the Prisma where', async () => {
            const parsed = await RequestListRoomSchema.parseAsync({
                skip: 0,
                take: 10,
                filter: {workSpaceId: 'ws-1', OR: [{workSpaceId: 'ws-other'}], NOT: {workSpaceId: 'ws-1'}},
            });
            expect(parsed.filter).toEqual({workSpaceId: 'ws-1'});
        });
    });
});
