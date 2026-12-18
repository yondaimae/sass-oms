import type {Target, TargetEnv} from "./targetEnv";

// ใช้ backup ล่าสุดใน backups/ ตัดสินว่ารันสคริปต์เขียนข้อมูล prod ได้หรือยัง — ดู docs/feature/ops/data-script-runner.md Rule D
// อ่านเวลาจาก marker (data-ops.json ที่ CLI เขียนหลัง backup สำเร็จ) ไม่ใช่ mtime ของไฟล์
export const BACKUP_MAX_AGE_MINUTES = 60;
export const BACKUP_MARKER_FILE = "data-ops.json";
const FUTURE_TOLERANCE_MS = 2 * 60_000;

export interface BackupMarker {
    env: TargetEnv;
    projectRef: string;
    createdAt: string;
    encrypted: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function backupDirName(env: TargetEnv, now: Date): string {
    const date = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`;
    const time = `${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
    return `${env}-${date}-${time}Z`;
}

export function backupMarker(target: Pick<Target, "env" | "projectRef">, createdAt: Date, encrypted: boolean): BackupMarker {
    return {env: target.env, projectRef: target.projectRef, createdAt: createdAt.toISOString(), encrypted};
}

const isMarker = (value: unknown): value is BackupMarker => {
    if (value === null || typeof value !== "object") return false;
    const marker = value as Record<string, unknown>;
    return typeof marker.env === "string" && typeof marker.projectRef === "string"
        && typeof marker.createdAt === "string" && !Number.isNaN(Date.parse(marker.createdAt)) && typeof marker.encrypted === "boolean";
};

export type BackupGateResult = { ok: true; dir: string; ageMinutes: number } | { ok: false; reason: string };

export function findFreshBackup(
    candidates: { dir: string; marker: unknown }[],
    target: Pick<Target, "env" | "projectRef">,
    now: Date,
    maxAgeMinutes = BACKUP_MAX_AGE_MINUTES,
): BackupGateResult {
    const usable = candidates
        .filter((candidate): candidate is { dir: string; marker: BackupMarker } => isMarker(candidate.marker))
        .filter(({marker}) => marker.env === target.env && marker.projectRef === target.projectRef)
        .filter(({marker}) => target.env !== "prod" || marker.encrypted)
        .map(({dir, marker}) => ({dir, ageMs: now.getTime() - Date.parse(marker.createdAt)}))
        .filter(({ageMs}) => ageMs >= -FUTURE_TOLERANCE_MS && ageMs <= maxAgeMinutes * 60_000)
        .sort((a, b) => a.ageMs - b.ageMs);
    if (usable.length === 0) {
        return {
            ok: false,
            reason: `no successful backup of ${target.env} (${target.projectRef}) from the last ${maxAgeMinutes} minutes in backups/ — run: make backup ENV=${target.env}`,
        };
    }
    return {ok: true, dir: usable[0].dir, ageMinutes: Math.max(0, Math.floor(usable[0].ageMs / 60_000))};
}
