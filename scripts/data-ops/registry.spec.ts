import {describe, it, expect} from 'vitest';
import {existsSync, readFileSync} from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {DATA_SCRIPTS} from './registry';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const makefile = readFileSync(path.join(ROOT, 'Makefile'), 'utf8');

describe('data script registry', () => {
    it('every registered script file exists and has a Makefile target calling it', () => {
        for (const [name, script] of Object.entries(DATA_SCRIPTS)) {
            expect(existsSync(path.join(ROOT, script.file)), script.file).toBe(true);
            expect(makefile, name).toMatch(new RegExp(`^${name}:\\n\\t.*run ${name} --env`, 'm'));
        }
    });

    it('has the backup target', () => {
        expect(makefile).toMatch(/^backup:\n\t.*\n\t.*backup --env/m);
    });
});
