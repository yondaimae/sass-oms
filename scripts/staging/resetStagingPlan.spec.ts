import {describe, it, expect, beforeEach, afterEach} from 'vitest';
import {randomBytes} from 'crypto';
import {readdirSync, readFileSync} from 'fs';
import path from 'path';
import {decryptPII, encryptPII} from '@/server/share/libs/crypto/piiCipher';
import {ENCRYPTED_PII_FIELDS} from '../pii-backfill/encryptedFields';
import {
    KEEP_ALWAYS, PARTIAL_TABLES, SEED_TABLES, WIPE_TABLES, planKeptPiiUpdates, reencryptedTables, resolveKeptRows, supabaseProjectRef,
    truncatedTables,
} from './resetStagingPlan';

const ALL_GROUPS = [...KEEP_ALWAYS, ...SEED_TABLES, ...PARTIAL_TABLES, ...WIPE_TABLES];

const schemaDir = path.resolve(__dirname, '../../prisma/schema');
const modelsInSchema = () => readdirSync(schemaDir).filter((f) => f.endsWith('.prisma')).flatMap((file) => {
    const content = readFileSync(path.join(schemaDir, file), 'utf8');
    return [...content.matchAll(/^model (\w+) \{([\s\S]*?)^}/gm)].map(([, model, body]) => ({
        model,
        schema: /@@schema\("(\w+)"\)/.exec(body)?.[1],
    }));
});

describe('reset staging plan', () => {
    it('classifies every Prisma model exactly once (a new model must be decided: keep, seed, partial or wipe)', () => {
        const classified = ALL_GROUPS.map((t) => t.model);
        expect(new Set(classified).size).toBe(classified.length);
        expect([...classified].sort()).toEqual(modelsInSchema().map((m) => m.model).sort());
    });

    it('names each table in the Postgres schema the model really lives in', () => {
        const actual = new Map(modelsInSchema().map((m) => [m.model, m.schema]));
        for (const table of ALL_GROUPS) expect(`${table.model}:${actual.get(table.model)}`).toBe(`${table.model}:${table.schema}`);
    });

    it('never truncates the receipt counter, so receipt numbers keep moving forward after a reset', () => {
        for (const scope of ['customer', 'all'] as const) {
            expect(truncatedTables(scope).map((t) => t.model)).not.toContain('PlanReceiptCounter');
            expect(truncatedTables(scope).map((t) => t.model)).toContain('PlanPurchaseReceipt');
        }
    });

    it('scope=customer truncates only customer data and keeps seed tables', () => {
        expect(truncatedTables('customer').map((t) => t.model)).toEqual(WIPE_TABLES.map((t) => t.model));
    });

    it('scope=all truncates every table except the platform payment setting and the receipt counter, so prisma/seed.ts can run again', () => {
        const truncated = truncatedTables('all').map((t) => t.model).sort();
        const kept = new Set<string>(KEEP_ALWAYS.map((t) => t.model));
        const expected = modelsInSchema().map((m) => m.model).filter((m) => !kept.has(m)).sort();
        expect(truncated).toEqual(expected);
    });

    it('scope=all wipes every table prisma/seed.ts writes (seed uses createMany and fails on existing rows)', () => {
        const seedSource = readFileSync(path.resolve(__dirname, '../../prisma/seed.ts'), 'utf8');
        const seeded = [...seedSource.matchAll(/\.(\w+)\.(?:createMany|create|upsert)\(/g)].map(([, delegate]) => delegate.toLowerCase());
        const truncated = new Set(truncatedTables('all').map((t) => t.model.toLowerCase()));
        for (const delegate of new Set(seeded)) expect(truncated.has(delegate) ? delegate : `${delegate} not truncated`).toBe(delegate);
    });

    it('keeps only active platform admins and the workspaces/tenants they belong to', () => {
        const kept = resolveKeptRows(
            [{profileId: 'admin', deletedAt: null}, {profileId: 'old-admin', deletedAt: new Date()}],
            [
                {profileId: 'admin', workspaceId: 'ws-a', tenantId: 't-a'},
                {profileId: 'admin', workspaceId: 'ws-b', tenantId: 't-a'},
                {profileId: 'old-admin', workspaceId: 'ws-old', tenantId: 't-old'},
                {profileId: 'customer', workspaceId: 'ws-c', tenantId: 't-c'},
            ],
        );
        expect(kept).toEqual({profileIds: ['admin'], workspaceIds: ['ws-a', 'ws-b'], tenantIds: ['t-a']});
    });

    it('keeps nothing when there is no platform admin', () => {
        expect(resolveKeptRows([], [{profileId: 'customer', workspaceId: 'ws', tenantId: 't'}]))
            .toEqual({profileIds: [], workspaceIds: [], tenantIds: []});
    });

    it('reads the project ref from a session pooler URL and the API URL', () => {
        expect(supabaseProjectRef(
            'postgresql://postgres.abcd1234:p%40ss@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres',
            'https://abcd1234.supabase.co',
        )).toBe('abcd1234');
        expect(supabaseProjectRef('postgresql://postgres:x@db.abcd1234.supabase.co:5432/postgres', 'https://abcd1234.supabase.co'))
            .toBe('abcd1234');
    });

    it('refuses when the database and the Supabase API belong to different projects', () => {
        expect(() => supabaseProjectRef(
            'postgresql://postgres.staging1:x@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres',
            'https://prod9999.supabase.co',
        )).toThrow(/different projects/);
    });

    it('refuses a URL that is not Supabase', () => {
        expect(() => supabaseProjectRef('postgresql://postgres:x@localhost:5432/postgres', 'https://abcd1234.supabase.co'))
            .toThrow(/Cannot read/);
    });
});

// docs/fix/security/reset-keeps-plaintext-pii.md — reset ต้องไม่ทิ้ง PII เป็น plaintext ในแถวที่เก็บไว้
describe('reset staging: kept rows end up encrypted', () => {
    const originalKey = process.env.PROFILE_PII_ENCRYPTION_KEY;
    beforeEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    });
    afterEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = originalKey;
    });

    it('Rule A: every encrypted PII table is either wiped or re-encrypted by the reset, in both scopes', () => {
        for (const scope of ['customer', 'all'] as const) {
            const truncated = new Set<string>(truncatedTables(scope).map((t) => t.model));
            const reencrypted = new Set<string>(reencryptedTables(scope));
            for (const model of Object.keys(ENCRYPTED_PII_FIELDS)) {
                expect(truncated.has(model) || reencrypted.has(model) ? model : `${scope}: ${model} kept as plaintext`).toBe(model);
            }
        }
    });

    it('Rule B: encrypts plaintext PII on the kept admin workspace and the platform payment setting (v2 format)', () => {
        const updates = planKeptPiiUpdates('customer', {
            workSpaces: [{id: 'ws-a', address: '1 Road', mobile: '0811111111', phone: '021111111'}],
            platformPaymentSettings: [{id: 'default', accountName: 'Platform Co', accountNumber: '111-2-33333-4', promptPayId: '0822222222'}],
        });
        expect(updates.workSpaces.map((u) => u.id)).toEqual(['ws-a']);
        expect(updates.platformPaymentSettings.map((u) => u.id)).toEqual(['default']);
        const ws = updates.workSpaces[0].data;
        const platform = updates.platformPaymentSettings[0].data;
        for (const value of [...Object.values(ws), ...Object.values(platform)]) expect(value).toMatch(/^v2\./);
        expect(Object.keys(ws).sort()).toEqual(['address', 'mobile', 'phone']);
        expect(decryptPII(ws.mobile)).toBe('0811111111');
        expect(decryptPII(platform.accountNumber)).toBe('111-2-33333-4');
    });

    it('Rule C: leaves already-encrypted and empty values alone, so a second reset changes nothing', () => {
        const updates = planKeptPiiUpdates('customer', {
            workSpaces: [
                {id: 'ws-done', address: encryptPII('1 Road'), mobile: null, phone: ''},
                {id: 'ws-half', address: encryptPII('2 Road'), mobile: '0811111111', phone: null},
            ],
            platformPaymentSettings: [{id: 'default', accountName: encryptPII('Platform Co'), accountNumber: null, promptPayId: null}],
        });
        expect(updates.workSpaces).toEqual([{id: 'ws-half', data: {mobile: expect.stringMatching(/^v2\./)}}]);
        expect(updates.platformPaymentSettings).toEqual([]);
    });

    it('Rule D: scope=all re-encrypts only the platform payment setting (workspaces are wiped)', () => {
        expect(reencryptedTables('all')).toEqual(['PlatformPaymentSetting']);
        const updates = planKeptPiiUpdates('all', {
            workSpaces: [{id: 'ws-a', address: '1 Road', mobile: null, phone: null}],
            platformPaymentSettings: [{id: 'default', accountName: 'Platform Co', accountNumber: null, promptPayId: null}],
        });
        expect(updates.workSpaces).toEqual([]);
        expect(updates.platformPaymentSettings.map((u) => u.id)).toEqual(['default']);
    });
});
