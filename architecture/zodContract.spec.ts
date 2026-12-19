import {describe, it, expect, vi} from 'vitest';

vi.mock('server-only', () => ({}));

import {PaymentMethodSchema, RequestListPaymentMethodSchema} from '@/server/billing/applications/dto/paymentMethod.dto';
import {WorkSpaceProfileUpdateSchema} from '@/server/tenant/applications/dto/workSpace.dto';
import {TenantPlanPurchaseReviewListSchema} from '@/server/tenant/applications/dto/tenantPlanPurchaseReview.dto';
import {storageDeleteSchema} from '@/server/storage/applications/dto/storage.dto';
import {userInviteSchema} from '@/server/users/applications/dto/userManagement.dto';
import {signUpEmailSchema} from '@/server/auth/applications/dto/signup.dto';
import {PasswordChangeSchema} from '@/server/auth/applications/dto/passwordChange.dto';
import {resetPasswordSchema} from '@/server/auth/applications/dto/resetPassword.dto';
import {RequestListSchema} from '@/server/share/zod/schema';
import {mapErrorToResponse} from '@/server/share/libs/error-mapper';
import {MessageKeyMap} from '@/messages';
import {z} from 'zod';

// สัญญาของ validation ที่ระบบพึ่ง (i18n key, การแปลงตัวเลข, default, กติกาข้าม field) — เขียนให้ผ่านบน zod 3 ก่อนอัปเกรด แล้วต้องผ่านเหมือนเดิม
// บน zod 4 ดู docs/fix/security/zod-4-migration.md
//
// S2a (docs/feature/bakery/S2a-remove-dorm-business-code.md) — schema ของหอ (room/slip/invoiceBatch/adjustment/utilitySetting) ถูกลบ
// ทุก case เดิมยังอยู่: ชี้ไป schema ที่เหลือ (payment-method, tenant, storage, users, auth) ตรงไหนที่มีกติกาเดียวกัน — ส่วนที่ไม่มี schema
// ไหนในระบบใช้ pattern นั้นแล้ว (coerce ตัวเลขจากฟอร์ม, จำนวนเงินต้องเป็นบวก, enum ที่ขาดได้ key required) ใช้ PATTERN ด้านล่างที่ลอก
// field เดิมมาเป๊ะ เพื่อคุมพฤติกรรม zod ที่ฟีเจอร์ร้านขนม (ราคาสินค้า B2) จะใช้ — B2 ให้ย้าย case เหล่านี้ไปชี้ schema สินค้าจริงแทน
const PATTERN = {
    // = SlipCreateSchema.amount/paymentDate เดิม
    moneyAndDate: z.object({
        amount: z.coerce.number({error: MessageKeyMap.validate.required}).positive(),
        paymentDate: z.coerce.date({error: MessageKeyMap.validate.required}),
    }),
    // = AdjustmentSchema.amount เดิม
    positiveAmount: z.object({
        amount: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>().gt(0, MessageKeyMap.validate.amountIsPositive)),
    }),
    // = InvoiceBatchCreateSchema.cycleMonth/cycleYear เดิม
    monthYear: z.object({
        cycleMonth: z.coerce.number().int().min(1).max(12),
        cycleYear: z.coerce.number().int(),
    }),
    // = UtilitySettingTypeSchema เดิม (enum ที่ขาดได้ key required แต่ค่าที่ไม่รู้จักได้ข้อความตั้งต้น)
    requiredEnum: z.object({
        type: z.enum(['A', 'B'], {
            error: (issue) => issue.input === undefined ? MessageKeyMap.validate.required : undefined,
        }),
    }),
};

type Parsable = { safeParse: (input: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } };

const messageAt = (schema: Parsable, input: unknown, path: string) => {
    const result = schema.safeParse(input);
    expect(result.success, `expected ${path} to fail`).toBe(false);
    return result.error!.issues.find((issue) => issue.path.join('.') === path)?.message;
};

const validMoney = {amount: '1500', paymentDate: '2026-10-01'};
const strongPassword = 'Secret#123';

describe('zod contract', () => {
    describe('Rule A: validation messages stay the i18n keys the UI translates', () => {
        it('reports the required key for an empty shop name', () => {
            expect(messageAt(WorkSpaceProfileUpdateSchema, {name: ''}, 'name')).toBe(MessageKeyMap.validate.required);
        });

        it('reports the required key for a missing storage path', () => {
            expect(messageAt(storageDeleteSchema, {path: '', bucket: 'workspace'}, 'path')).toBe(MessageKeyMap.validate.required);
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

        // B2: PATTERN — ย้ายไปชี้ schema สินค้า/ราคาจริง (ตอนนี้ทดสอบ zod ไม่ใช่สัญญาของแอป)
        it('reports the required key for a missing enum value (pattern)', () => {
            expect(messageAt(PATTERN.requiredEnum, {}, 'type')).toBe(MessageKeyMap.validate.required);
        });

        // B2: PATTERN — ย้ายไปชี้ schema สินค้า/ราคาจริง (ตอนนี้ทดสอบ zod ไม่ใช่สัญญาของแอป)
        it('reports the positive-amount key for a zero amount (pattern)', () => {
            expect(messageAt(PATTERN.positiveAmount, {amount: '0'}, 'amount')).toBe(MessageKeyMap.validate.amountIsPositive);
        });
    });

    describe('Rule B: money and number values from forms convert to numbers (pattern)', () => {
        // B2: PATTERN — ย้ายไปชี้ schema สินค้า/ราคาจริง (ตอนนี้ทดสอบ zod ไม่ใช่สัญญาของแอป)
        it('coerces a decimal string amount to a number', () => {
            expect(PATTERN.moneyAndDate.parse({...validMoney, amount: '12.5'}).amount).toBe(12.5);
            expect(PATTERN.positiveAmount.parse({amount: '3500.75'}).amount).toBe(3500.75);
        });

        // B2: PATTERN — ย้ายไปชี้ schema สินค้า/ราคาจริง (ตอนนี้ทดสอบ zod ไม่ใช่สัญญาของแอป)
        it.each(['abc', '0', '-5'])('rejects amount %j', (amount) => {
            expect(PATTERN.moneyAndDate.safeParse({...validMoney, amount}).success).toBe(false);
        });

        // B2: PATTERN — ย้ายไปชี้ schema สินค้า/ราคาจริง (ตอนนี้ทดสอบ zod ไม่ใช่สัญญาของแอป)
        it('coerces month numbers', () => {
            const parsed = PATTERN.monthYear.parse({cycleMonth: '10', cycleYear: '2026'});
            expect(parsed.cycleMonth).toBe(10);
            expect(parsed.cycleYear).toBe(2026);
        });

        // B2: PATTERN — ย้ายไปชี้ schema สินค้า/ราคาจริง (ตอนนี้ทดสอบ zod ไม่ใช่สัญญาของแอป)
        it('rejects a month outside 1-12', () => {
            expect(PATTERN.monthYear.safeParse({cycleMonth: '13', cycleYear: '2026'}).success).toBe(false);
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

        it('reports a mismatched reset-password confirmation on confirmPassword', () => {
            expect(messageAt(resetPasswordSchema, {token: 't', newPassword: strongPassword, confirmPassword: 'Other#1234'}, 'confirmPassword'))
                .toBe(MessageKeyMap.validate.invalidPasswordAndConfirmPassword);
        });

        it('defaults an omitted review-list status to PENDING', () => {
            expect(TenantPlanPurchaseReviewListSchema.parse({}).status).toBe('PENDING');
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
        // B2: PATTERN — ย้ายไปชี้ schema สินค้า/ราคาจริง (ตอนนี้ทดสอบ zod ไม่ใช่สัญญาของแอป)
        it('reports the required key for a missing amount and payment date (pattern)', () => {
            expect(messageAt(PATTERN.moneyAndDate, {}, 'amount')).toBe(MessageKeyMap.validate.required);
            expect(messageAt(PATTERN.moneyAndDate, {}, 'paymentDate')).toBe(MessageKeyMap.validate.required);
        });

        it('rejects Infinity from an overflowing numeric string', () => {
            expect(PATTERN.moneyAndDate.safeParse({...validMoney, amount: '1e999'}).success).toBe(false);
            expect(RequestListPaymentMethodSchema.safeParse({skip: 0, take: Infinity, filter: {workSpaceId: 'ws-1'}}).success).toBe(false);
        });

        it('keeps the default message (not the required key) for an unknown enum value', () => {
            expect(messageAt(PaymentMethodSchema, {type: 'GAS', label: 'x'}, 'type')).not.toBe(MessageKeyMap.validate.required);
            expect(messageAt(userInviteSchema, {email: 'a@b.co', firstName: 'A', lastName: 'B', roleId: 'SUPER_ADMIN'}, 'roleId'))
                .not.toBe(MessageKeyMap.validate.required);
            expect(messageAt(PATTERN.requiredEnum, {type: 'GAS'}, 'type')).not.toBe(MessageKeyMap.validate.required);
        });
    });

    describe('Rule G: a ZodError from a real schema maps to VALIDATION_ERROR', () => {
        it('maps an error thrown by parseAsync with its issues', async () => {
            const error = await WorkSpaceProfileUpdateSchema.parseAsync({name: ''}).catch((e: unknown) => e);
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
            const parsed = await RequestListPaymentMethodSchema.parseAsync({
                skip: 0,
                take: 10,
                filter: {workSpaceId: 'ws-1', OR: [{workSpaceId: 'ws-other'}], NOT: {workSpaceId: 'ws-1'}},
            });
            expect(parsed.filter).toEqual({workSpaceId: 'ws-1'});
        });
    });
});
