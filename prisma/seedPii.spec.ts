import {describe, it, expect} from 'vitest';
import {readdirSync, readFileSync} from 'fs';
import path from 'path';
import {ENCRYPTED_PII_FIELDS} from '../scripts/pii-backfill/encryptedFields';

// docs/fix/security/reset-keeps-plaintext-pii.md Rule E — seed ที่เขียนตรงเข้า DB ต้องเข้ารหัสเอง (CLAUDE.md "Repository Pattern")
const delegate = (model: string) => model[0].toLowerCase() + model.slice(1);
const CIPHER_IMPORT = /from\s+["'][^"']*(crypto\/piiCipher|crypto\/piiField|pii-backfill\/planRowUpdate)["']/;

const seedScripts = () => readdirSync(__dirname)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
    .map((file) => ({file, source: readFileSync(path.join(__dirname, file), 'utf8')}));

describe('seed scripts and encrypted PII', () => {
    it('Rule E: no seed script writes an encrypted PII field without the PII cipher', () => {
        const offenders: string[] = [];
        for (const {file, source} of seedScripts()) {
            for (const [model, fields] of Object.entries(ENCRYPTED_PII_FIELDS)) {
                const writes = new RegExp(`\\.${delegate(model)}\\.(create|createMany|createManyAndReturn|update|updateMany|upsert)\\(`).test(source);
                const touchesPii = fields.some((field) => new RegExp(`\\b${field}\\s*:`).test(source));
                if (writes && touchesPii && !CIPHER_IMPORT.test(source)) offenders.push(`${file} (${model})`);
            }
        }
        expect(offenders).toEqual([]);
    });

    it('Rule E: detects a plaintext write (guard self-check)', () => {
        const source = `await prisma.workSpaces.update({where: {id}, data: {mobile: '0811111111'}});`;
        const writes = /\.workSpaces\.(create|createMany|createManyAndReturn|update|updateMany|upsert)\(/.test(source);
        expect(writes && /\bmobile\s*:/.test(source) && !CIPHER_IMPORT.test(source)).toBe(true);
    });
});
