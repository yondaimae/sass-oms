import {existsSync, readFileSync} from "fs";
import path from "path";
import {parse} from "dotenv";
import {supabaseProjectRef} from "../staging/resetStagingPlan";

// เลือก environment เป้าหมายของสคริปต์ข้อมูล + สร้าง env ของ child process จาก .env.<env> เท่านั้น
// ดู docs/feature/ops/data-script-runner.md Rule A/B — ข้อความ error ระบุแค่ชื่อตัวแปร/ไฟล์ ไม่ใส่ค่า

export class DataOpsError extends Error {
}

export const TARGET_ENVS = ["dev", "staging", "prod"] as const;
export type TargetEnv = typeof TARGET_ENVS[number];

export interface Target {
    env: TargetEnv;
    host: string;
    projectRef: string;
}

export const BASE_REQUIRED = ["DATA_OPS_PROJECT_REF", "DIRECT_URL", "NEXT_PUBLIC_SUPABASE_URL"] as const;

// ตัวแปรจากเครื่องที่ child ต้องใช้ทำงาน (หา node/tsx/docker) — ไม่มีค่าเชื่อมต่อ DB หรือ key ใดๆ
const INHERITED_ALLOWLIST = ["PATH", "HOME", "USER", "TMPDIR", "LANG", "LC_ALL", "TERM", "SHELL", "DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_CONFIG"];

export function parseTargetEnv(value: unknown): TargetEnv {
    if (typeof value === "string" && (TARGET_ENVS as readonly string[]).includes(value)) return value as TargetEnv;
    throw new DataOpsError(`ENV must be one of ${TARGET_ENVS.join("|")} (e.g. make backup ENV=staging)`);
}

export const envFileName = (env: TargetEnv) => `.env.${env}`;

// ไม่ fallback ไป .env — ไม่มีไฟล์ = หยุด
export function loadEnvFile(root: string, env: TargetEnv): Record<string, string> {
    const file = path.join(root, envFileName(env));
    if (!existsSync(file)) {
        throw new DataOpsError(`${envFileName(env)} not found — copy ${envFileName(env)}.example and fill it in (never falls back to .env)`);
    }
    return parse(readFileSync(file));
}

const parseUrl = (name: string, value: string) => {
    try {
        return new URL(value);
    } catch {
        throw new DataOpsError(`${name} in the env file is not a valid URL`);
    }
};

export function resolveTarget(
    env: TargetEnv,
    values: Record<string, string>,
    required: readonly string[],
    otherRefs: Partial<Record<TargetEnv, string>>,
): Target {
    const missing = [...BASE_REQUIRED, ...required].filter((key) => !values[key]?.trim());
    if (missing.length > 0) throw new DataOpsError(`${envFileName(env)} is missing: ${[...new Set(missing)].sort().join(", ")}`);

    const db = parseUrl("DIRECT_URL", values.DIRECT_URL);
    parseUrl("NEXT_PUBLIC_SUPABASE_URL", values.NEXT_PUBLIC_SUPABASE_URL);
    let projectRef: string;
    try {
        projectRef = supabaseProjectRef(values.DIRECT_URL, values.NEXT_PUBLIC_SUPABASE_URL);
    } catch (error) {
        throw new DataOpsError(error instanceof Error ? error.message : "Cannot read the Supabase project ref");
    }
    if (projectRef !== values.DATA_OPS_PROJECT_REF.trim()) {
        throw new DataOpsError(`${envFileName(env)}: DATA_OPS_PROJECT_REF (${values.DATA_OPS_PROJECT_REF.trim()}) does not match the project in DIRECT_URL (${projectRef})`);
    }
    // กัน copy .env.staging เป็น .env.prod แล้วลืมแก้
    if (env === "prod") {
        for (const other of ["dev", "staging"] as const) {
            if (otherRefs[other] && otherRefs[other] === projectRef) {
                throw new DataOpsError(`.env.prod points at the same project as .env.${other} (${projectRef})`);
            }
        }
    }
    return {env, host: db.hostname, projectRef};
}

export function describeTarget(target: Target, script: string, mode: string): string {
    return `target=${target.env} host=${target.host} project=${target.projectRef} script=${script} mode=${mode}`;
}

// env ของ child = allowlist จากเครื่อง + .env.<env> — ตัวแปรที่ Makefile export มาจาก .env ไม่ติดไป
// DOTENV_CONFIG_PATH ทำให้ `import "dotenv/config"` ในสคริปต์/prisma.ts โหลด .env.<env> แทน .env (dotenv เติมตัวที่ขาด)
export function inheritedBaseEnv(inherited: Record<string, string | undefined>): Record<string, string> {
    const base: Record<string, string> = {};
    for (const key of INHERITED_ALLOWLIST) {
        const value = inherited[key];
        if (value !== undefined) base[key] = value;
    }
    return base;
}

export function buildChildEnv(inherited: Record<string, string | undefined>, values: Record<string, string>, root: string, env: TargetEnv): Record<string, string> {
    return {
        ...inheritedBaseEnv(inherited),
        ...values,
        DATABASE_URL: values.DIRECT_URL,
        DOTENV_CONFIG_PATH: path.join(root, envFileName(env)),
        DOTENV_CONFIG_QUIET: "true",
    };
}
