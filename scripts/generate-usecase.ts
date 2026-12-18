// pnpm gen:usecase --domain users --folder profile-find-by-id --name ProfileFindById \
//   --repo IProfileRepository --repo-import @/server/users/domain/repositories/profile.repository \
//   --method findById --entity Profile --kind read
//
// สร้าง Orchestrator + UseCase + spec 2 ไฟล์ (ไม่เขียนทับไฟล์ที่มีอยู่) — ดู CLAUDE.md § Public Service Layer
import fs from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {findConflicts, renderUseCaseFiles} from './generateUseCase.template';

const {values} = parseArgs({
    options: {
        domain: {type: 'string'}, folder: {type: 'string'}, name: {type: 'string'}, repo: {type: 'string'},
        'repo-import': {type: 'string'}, method: {type: 'string'}, entity: {type: 'string'}, kind: {type: 'string'},
    },
});

const required = ['domain', 'folder', 'name', 'repo', 'repo-import', 'method', 'entity', 'kind'] as const;
const missing = required.filter((key) => !values[key]);
if (missing.length || !['read', 'mutation'].includes(values.kind ?? '')) {
    console.error(`missing/invalid: ${missing.join(', ') || '--kind (read|mutation)'}`);
    process.exit(1);
}

const files = renderUseCaseFiles({
    domain: values.domain!, folder: values.folder!, name: values.name!, repo: values.repo!,
    repoImport: values['repo-import']!, method: values.method!, entity: values.entity!,
    kind: values.kind as 'read' | 'mutation',
});

const conflicts = findConflicts(files, (p) => fs.existsSync(p));
if (conflicts.length) {
    console.error(`refusing to overwrite:\n  ${conflicts.join('\n  ')}`);
    process.exit(1);
}

for (const file of files) {
    fs.mkdirSync(path.dirname(file.path), {recursive: true});
    fs.writeFileSync(file.path, file.content);
    console.log(`created ${file.path}`);
}
