import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import path from 'node:path';

// เวอร์ชันที่แอปแสดง (server/share/libs/appVersion.ts) ต้องเป็นค่าเดียวกับ label ของ image ที่ `make version` อ่าน — CI จึงต้องส่ง
// output ของ docker/metadata-action ตัวเดียวกับที่ใช้เป็น labels เข้า build-args ไม่ใช่คำนวณเวอร์ชันซ้ำเอง
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

describe('app version matches the image labels', () => {
    it('CI passes the metadata version and revision labels as build args', () => {
        const workflow = read('.github/workflows/docker-image.yml');
        expect(workflow).toMatch(/labels: \$\{\{ steps\.meta\.outputs\.labels \}\}/);
        expect(workflow).toContain('APP_VERSION=${{ steps.meta.outputs.version }}');
        expect(workflow).toContain("APP_REVISION=${{ fromJSON(steps.meta.outputs.json).labels['org.opencontainers.image.revision'] }}");
    });

    it('the runner image exposes the build args as APP_VERSION/APP_REVISION (empty = dev)', () => {
        const dockerfile = read('Dockerfile');
        const runner = dockerfile.slice(dockerfile.indexOf('AS runner'));
        expect(runner).toMatch(/ARG APP_VERSION=""\s/);
        expect(runner).toMatch(/ARG APP_REVISION=""\s/);
        expect(runner).toMatch(/APP_VERSION=\$\{APP_VERSION\}/);
        expect(runner).toMatch(/APP_REVISION=\$\{APP_REVISION\}/);
    });
});
