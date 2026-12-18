import {DataOpsError} from "./targetEnv";

// เวอร์ชันของแอปที่ DB ต้นทางรันอยู่ — make backup บันทึกลง manifest.txt, make restore-test เทียบ migration กับเวอร์ชันนั้น
// prod: label ของ image ที่ web-1/web-2 รันอยู่ (ssh $DEPLOY_SSH 'cd ~/deployment && make -s version' — deploy/Makefile `version:`)
// docs/feature/ops/backup-restore-interactive.md Rule H

export interface DeployVersion {
    version: string; // tag ของ git เช่น v0.8.0
    revision: string; // commit ที่ CI build image (label org.opencontainers.image.revision)
}

const normalizeTag = (label: string) => (label.startsWith("v") ? label : `v${label}`);

// แถวของ `make version`: SERVICE VERSION REVISION IMAGE STATUS
export function parseDeployVersion(output: string): DeployVersion {
    const rows = new Map<string, { version: string; revision: string }>();
    for (const line of output.split("\n")) {
        const [service, version, revision] = line.trim().split(/\s+/);
        if (service === "web-1" || service === "web-2") rows.set(service, {version: version ?? "", revision: revision ?? ""});
    }
    const valid = (r?: { version: string; revision: string }) => r && /^v?\d+\.\d+\.\d+$/.test(r.version) && /^[0-9a-f]{40}$/.test(r.revision);
    const web1 = rows.get("web-1");
    const web2 = rows.get("web-2");
    if (!valid(web1) || !valid(web2)) {
        throw new DataOpsError("could not read the version labels of web-1 and web-2 (not running, or image not built by CI)");
    }
    if (web1!.version !== web2!.version || web1!.revision !== web2!.revision) {
        throw new DataOpsError(`web-1 (${web1!.version}) and web-2 (${web2!.version}) run different images — release in progress? retry after it finishes`);
    }
    return {version: normalizeTag(web1!.version), revision: web1!.revision};
}

const semver = (tag: string) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag)?.slice(1).map(Number) ?? null;

// เฉพาะ tag release vX.Y.Z (ไม่รวม rc/อื่นๆ) ใหม่สุดก่อน
export function sortTagsNewestFirst(tags: string[]): string[] {
    return tags.filter((t) => semver(t)).sort((a, b) => {
        const [x, y] = [semver(a)!, semver(b)!];
        return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
    });
}

// อ่านเวอร์ชันเองไม่ได้ → เสนอ tag ใหม่สุดที่รายชื่อ migration ตรงกับที่ DB apply แล้วพอดี (ค่า default ของคำถาม ไม่ใช่คำตอบ)
export function suggestTag(tagsNewestFirst: string[], migrationsOf: (tag: string) => string[], applied: string[]): string | null {
    const want = [...new Set(applied)].sort().join("\n");
    return tagsNewestFirst.find((tag) => [...new Set(migrationsOf(tag))].sort().join("\n") === want) ?? null;
}

// DEPLOY_SSH ใน .env.prod — user@host หรือชื่อ Host ใน ~/.ssh/config เท่านั้น (ห้ามขึ้นต้นด้วย - / มีช่องว่าง = ไม่ใช่ option ของ ssh)
export function assertSshTarget(value: string): void {
    if (!/^([A-Za-z0-9._-]+@)?[A-Za-z0-9][A-Za-z0-9.-]*$/.test(value)) {
        throw new DataOpsError("DEPLOY_SSH in .env.prod must be user@host or an ssh config Host name");
    }
}
