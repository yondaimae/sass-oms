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
import {ProductCreateSchema, ProductMoveSchema} from '@/server/catalog/applications/dto/product.dto';
import {OrderCreateSchema} from '@/server/order/applications/dto/order.dto';
import {RequestListSchema} from '@/server/share/zod/schema';
import {mapErrorToResponse} from '@/server/share/libs/error-mapper';
import {MessageKeyMap} from '@/messages';
import {z} from 'zod';

// สัญญาของ validation ที่ระบบพึ่ง (i18n key, การแปลงตัวเลข, default, กติกาข้าม field) — เขียนให้ผ่านบน zod 3 ก่อนอัปเกรด แล้วต้องผ่านเหมือนเดิม
// บน zod 4 ดู docs/fix/security/zod-4-migration.md
//
// S2a (docs/feature/bakery/S2a-remove-dorm-business-code.md) — schema ของหอ (room/slip/invoiceBatch/adjustment/utilitySetting) ถูกลบ
// ทุก case เดิมยังอยู่: ชี้ไป schema ที่เหลือ (payment-method, tenant, storage, users, auth) ตรงไหนที่มีกติกาเดียวกัน — ส่วนที่ไม่มี schema
// ไหนในระบบใช้ pattern นั้น เคยใช้ object จำลองที่ลอก field เดิมมาเป๊ะ (ลบแล้วใน B4)
//
// B2 (docs/feature/bakery/B2-products-attributes.md มติข้อ 2–3) — จำนวนเงิน/enum ย้ายไปชี้ schema สินค้าจริงแล้ว
// (ProductCreateSchema.price · ProductCreateSchema.name · ProductMoveSchema.direction)
// B4 (docs/feature/bakery/B4-order-entry.md) — case วันที่/เดือนที่เคยใช้ object จำลอง ย้ายไปชี้ schema วันที่ของออเดอร์ (OrderCreateSchema) แล้ว
const product = (price: unknown) => ({workSpaceId: 'ws-1', name: 'แป้งกะทิ', price});
const orderInput = (dates: Record<string, unknown>) => ({
    workSpaceId: 'ws-1', customerName: 'ลูกค้า', channel: 'LINE', orderedOn: '2026-10-01', dueOn: '2026-10-05',
    itemsAmount: '100', shippingAmount: '0',
    items: [{productId: 'p-1', productAttributeId: null, ballCount: '10'}], packs: [{packTypeId: 'pk-1', quantity: '1'}],
    ...dates,
});

type Parsable = { safeParse: (input: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } };

const messageAt = (schema: Parsable, input: unknown, path: string) => {
    const result = schema.safeParse(input);
    expect(result.success, `expected ${path} to fail`).toBe(false);
    return result.error!.issues.find((issue) => issue.path.join('.') === path)?.message;
};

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

        it('reports the required key for a missing move direction', () => {
            expect(messageAt(ProductMoveSchema, {workSpaceId: 'ws-1', id: 'p-1'}, 'direction')).toBe(MessageKeyMap.validate.required);
        });

        it('reports the positive-amount key for a zero product price', () => {
            expect(messageAt(ProductCreateSchema, product('0'), 'price')).toBe(MessageKeyMap.validate.amountIsPositive);
        });
    });

    describe('Rule B: money and number values from forms convert to numbers', () => {
        it('coerces a decimal string product price to a number', () => {
            expect(ProductCreateSchema.parse(product('12.5')).price).toBe(12.5);
            expect(ProductCreateSchema.parse(product(3500.75)).price).toBe(3500.75);
        });

        it.each(['abc', '0', '-5'])('rejects product price %j', (price) => {
            expect(ProductCreateSchema.safeParse(product(price)).success).toBe(false);
        });

        // B4 — เดิมทดสอบเดือน 1–12 ด้วย object จำลอง → วันที่ของออเดอร์: วันตามปฏิทินคงเป็นค่าเดิม (ไม่แปลงเป็นเวลา)
        it('keeps an order due date as the same calendar date', () => {
            const parsed = OrderCreateSchema.parse(orderInput({dueOn: '2026-10-05'}));
            expect(parsed.dueOn).toBe('2026-10-05');
            expect(parsed.orderedOn).toBe('2026-10-01');
        });

        // B4 — เดิมปฏิเสธเดือน 13 ด้วย object จำลอง → วันที่ของออเดอร์ที่เดือน/วันไม่มีจริง
        it('rejects an order date with a month outside 1-12 or a day that does not exist', () => {
            expect(OrderCreateSchema.safeParse(orderInput({dueOn: '2026-13-01'})).success).toBe(false);
            expect(OrderCreateSchema.safeParse(orderInput({dueOn: '2026-02-30'})).success).toBe(false);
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
        it('reports the required key for a missing product name', () => {
            expect(messageAt(ProductCreateSchema, {workSpaceId: 'ws-1'}, 'name')).toBe(MessageKeyMap.validate.required);
        });

        // B4 — เดิมวันชำระ (object จำลอง) → วันส่งของออเดอร์ที่ไม่ได้ใส่ได้ key required
        it('reports the required key for a missing order due date', () => {
            expect(messageAt(OrderCreateSchema, orderInput({dueOn: undefined}), 'dueOn')).toBe(MessageKeyMap.validate.required);
        });

        it('rejects Infinity from an overflowing numeric string', () => {
            expect(ProductCreateSchema.safeParse(product('1e999')).success).toBe(false);
            expect(RequestListPaymentMethodSchema.safeParse({skip: 0, take: Infinity, filter: {workSpaceId: 'ws-1'}}).success).toBe(false);
        });

        it('keeps the default message (not the required key) for an unknown enum value', () => {
            expect(messageAt(PaymentMethodSchema, {type: 'GAS', label: 'x'}, 'type')).not.toBe(MessageKeyMap.validate.required);
            expect(messageAt(userInviteSchema, {email: 'a@b.co', firstName: 'A', lastName: 'B', roleId: 'SUPER_ADMIN'}, 'roleId'))
                .not.toBe(MessageKeyMap.validate.required);
            expect(messageAt(ProductMoveSchema, {workSpaceId: 'ws-1', id: 'p-1', direction: 'SIDEWAYS'}, 'direction'))
                .not.toBe(MessageKeyMap.validate.required);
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
