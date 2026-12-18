import {describe, it, expect} from 'vitest';
import {findLogPiiRisks, useCaseFiles} from './logPii';

// ห้าม PII ใน log (CLAUDE.md) — ดู docs/fix/logger/pii-in-logs.md
describe('findLogPiiRisks', () => {
    it('flags an email, name or phone used as entityId', () => {
        expect(findLogPiiRisks('a.usecase.ts', 'logAuditSuccess(l, m, {entityId: command.email})'))
            .toEqual(['a.usecase.ts: uses personal data as entityId']);
        expect(findLogPiiRisks('a.usecase.ts', 'logAuditFail(l, m, {entityId: profile?.lastName})'))
            .toEqual(['a.usecase.ts: uses personal data as entityId']);
    });

    it('flags a direct logger call', () => {
        expect(findLogPiiRisks('a.usecase.ts', "this.logger.info('done', {id})"))
            .toEqual(['a.usecase.ts: calls the logger directly instead of the redacting helpers']);
    });

    it('accepts ids, hashes and the helpers', () => {
        const content = "logAuditSuccess(this.logger, 'm', {entityId: result.id}); logAuditFail(this.logger, 'm', {entityId: hashEmailForLog(command.email)})";
        expect(findLogPiiRisks('a.usecase.ts', content)).toEqual([]);
    });
});

describe('use case logging', () => {
    it('Rule E: no use case uses personal data as entityId or bypasses the redacting helpers', () => {
        const files = useCaseFiles();
        expect(files.length).toBeGreaterThan(0);
        expect(files.flatMap(({file, content}) => findLogPiiRisks(file, content))).toEqual([]);
    });
});

// Next.js 16 log ทุกการเรียก server action พร้อม argument ลง terminal เป็นค่าเริ่มต้น — รวมอีเมลและรหัสผ่านตอน sign-in
// (พบตอน verify: docs/fix/logger/pii-in-logs.md)
describe('Next.js server function logging', () => {
    it('Rule A: does not print server action arguments (passwords, emails) to the terminal', async () => {
        const {default: config} = await import('../next.config.mjs');
        // logging: false ปิดทุกอย่างอยู่แล้ว — ไม่งั้นต้องปิด serverFunctions ตรงๆ
        const logging = config.logging;
        expect(logging === false || logging?.serverFunctions === false).toBe(true);
    });
});
