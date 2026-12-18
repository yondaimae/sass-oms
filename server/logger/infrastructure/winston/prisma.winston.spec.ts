import {describe, it, expect, vi} from 'vitest';
import {PrismaTransport} from './prisma.winston';

// error digest — docs/feature/logger/error-digest-email.md
const makeTransport = () => {
    const create = vi.fn().mockResolvedValue({});
    const transport = new PrismaTransport({prisma: {errorLog: {create}, auditLog: {create: vi.fn()}} as any});
    return {transport, create};
};
const log = (transport: PrismaTransport, info: Record<string, unknown>) => new Promise<void>((resolve) => transport.log(info, resolve));

describe('PrismaTransport — ErrorLog', () => {
    it('Rule A: stores whether the error was expected and its code', async () => {
        const {transport, create} = makeTransport();
        await log(transport, {level: 'error', layer: 'usecase', action: 'RoomCreate', message: 'name exists', isExpected: true, code: 'error.room.nameExist', type: 'domain'});
        await log(transport, {level: 'error', layer: 'usecase', action: 'InvoiceBatchCreate', message: 'boom', isExpected: false, type: 'unexpected'});

        expect(create.mock.calls[0][0].data).toMatchObject({action: 'RoomCreate', isExpected: true, code: 'error.room.nameExist'});
        expect(create.mock.calls[1][0].data).toMatchObject({action: 'InvoiceBatchCreate', isExpected: false});
        expect(create.mock.calls[1][0].data.code).toBeUndefined();
    });
});

// F6 — ด่านสำรองของ AuditLog/ErrorLog ใช้กติกา key ลับชุดเดียวกับ redactForLog ดู docs/fix/security/session-cookie-axios-token-log.md
describe('PrismaTransport — secret keys', () => {
    const SECRETS = {tokenHash: 'th-raw', refreshToken: 'rt-raw', accessToken: 'at-raw', signedUrl: 'url-raw', apiKey: 'key-raw'};

    it('Rule F: AuditLog/ErrorLog second layer redacts the same keys, including refreshToken and accessToken', async () => {
        const auditCreate = vi.fn().mockResolvedValue({});
        const errorCreate = vi.fn().mockResolvedValue({});
        const transport = new PrismaTransport({prisma: {errorLog: {create: errorCreate}, auditLog: {create: auditCreate}} as any});

        await log(transport, {level: 'info', audit: true, action: 'VERIFY_EMAIL', entityType: 'User', input: SECRETS, metadata: {nested: SECRETS}});
        await log(transport, {level: 'error', layer: 'usecase', action: 'VerifyEmail.handle', message: 'boom', replay: {input: SECRETS}});

        const written = JSON.stringify([auditCreate.mock.calls, errorCreate.mock.calls]);
        expect(auditCreate).toHaveBeenCalled();
        expect(errorCreate).toHaveBeenCalled();
        for (const raw of Object.values(SECRETS)) expect(written).not.toContain(raw);
    });

    it('Rule I: AuditLog/ErrorLog second layer also redacts payment account and address fields', async () => {
        const PAYMENT = {accountName: 'Somchai-x', accountNumber: '123-4-56789-0', promptPayId: '0899999999', qrPayload: '0002010102119999', address: '99 Soi Secret'};
        const auditCreate = vi.fn().mockResolvedValue({});
        const errorCreate = vi.fn().mockResolvedValue({});
        const transport = new PrismaTransport({prisma: {errorLog: {create: errorCreate}, auditLog: {create: auditCreate}} as any});

        await log(transport, {level: 'info', audit: true, action: 'PAYMENT_METHOD_CREATE', entityType: 'PaymentMethod', input: PAYMENT, after: PAYMENT});
        await log(transport, {level: 'error', layer: 'usecase', action: 'PaymentMethodCreate.handle', message: 'boom', replay: {input: PAYMENT}});

        const written = JSON.stringify([auditCreate.mock.calls, errorCreate.mock.calls]);
        for (const raw of Object.values(PAYMENT)) expect(written).not.toContain(raw);
    });
});
