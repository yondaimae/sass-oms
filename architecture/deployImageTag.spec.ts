import {describe, it, expect} from 'vitest';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import path from 'node:path';

// release ต้องผูกกับเวอร์ชันชัดเจน (X.Y.Z) เสมอ — `:latest` ทำให้ไม่รู้ว่า prod รันอะไร และ rollback ไม่รู้จะถอยไปไหน
// (เคยเกิดจริง: prod รัน 0.6.1 แต่ `make version` แสดง `:latest`) ดู docs/fix/billing/plan-purchase-slip-upload.md (Q5, Rule D)
const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'deploy/check-image-tag.sh');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

const check = (image: string) => spawnSync('bash', [SCRIPT, image], {encoding: 'utf8'});

describe('deploy/check-image-tag.sh — Rule D: a release names an explicit version', () => {
    it('accepts ghcr.io/<owner>/<repo>:X.Y.Z', () => {
        for (const image of ['ghcr.io/yondaimae/codenormal-dorm:0.6.1', 'ghcr.io/yondaimae/codenormal-dorm:10.20.300']) {
            const result = check(image);
            expect(result.status, `${image}: ${result.stderr}`).toBe(0);
        }
    });

    it('rejects :latest, :sha-*, :X.Y and an image without a tag', () => {
        for (const image of [
            'ghcr.io/yondaimae/codenormal-dorm:latest',
            'ghcr.io/yondaimae/codenormal-dorm:sha-0165424',
            'ghcr.io/yondaimae/codenormal-dorm:0.6',
            'ghcr.io/yondaimae/codenormal-dorm',
            'ghcr.io/yondaimae/codenormal-dorm:v0.6.1',
            'ghcr.io/yondaimae/codenormal-dorm:0.6.1-rc1',
            '',
        ]) {
            const result = check(image);
            expect(result.status, JSON.stringify(image)).not.toBe(0);
            expect(result.stderr, JSON.stringify(image)).toMatch(/X\.Y\.Z/);
        }
    });
});

describe('deploy wiring (Q5)', () => {
    const makefile = read('deploy/Makefile');

    it('make check runs the tag check and the VPS must have the script', () => {
        expect(makefile).toMatch(/deploy\/check-image-tag\.sh "\$\$IMG"/);
        expect(makefile).toMatch(/for f in [^;]*deploy\/check-image-tag\.sh/);
    });

    it('make version prints the image version and revision labels of each running container', () => {
        const version = makefile.slice(makefile.indexOf('\nversion:'), makefile.indexOf('\nlogs:'));
        expect(version).toContain('org.opencontainers.image.version');
        expect(version).toContain('org.opencontainers.image.revision');
    });

    it('CI no longer publishes a :latest image', () => {
        const workflow = read('.github/workflows/docker-image.yml');
        expect(workflow).not.toMatch(/value=latest/);
        // metadata-action เติม :latest ให้ tag semver เองถ้าไม่ปิด (flavor latest=auto เป็นค่าเริ่มต้น)
        expect(workflow).toMatch(/flavor: \|\s+latest=false/);
    });

    it('compose has no silent :latest fallback when IMAGE is missing', () => {
        expect(read('docker-compose.yml')).not.toMatch(/IMAGE:-[^}]*latest/);
    });
});
