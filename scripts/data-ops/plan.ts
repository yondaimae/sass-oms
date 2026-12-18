import type {TargetEnv} from "./targetEnv";

// ลำดับขั้นของการรันสคริปต์ข้อมูล — ดู docs/feature/ops/data-script-runner.md Rule C/D/E
export interface Step {
    label: "dry-run" | "apply" | "verify";
    args: string[];
}

export function planSteps(apply: boolean): Step[] {
    if (!apply) return [{label: "dry-run", args: ["--dry-run"]}];
    return [{label: "apply", args: []}, {label: "verify", args: ["--dry-run", "--expect-none"]}];
}

export const PROD_CONFIRM_WORD = "prod";

export const isProdConfirmed = (answer: string | null | undefined) => typeof answer === "string" && answer.trim() === PROD_CONFIRM_WORD;

export interface RunDeps {
    checkBackup: () => { ok: true } | { ok: false; reason: string };
    isTTY: boolean;
    ask: (question: string) => Promise<string>;
    runStep: (step: Step) => Promise<number>;
    log: (message: string) => void;
}

// prod + apply: เช็ค backup ก่อน แล้วค่อยถาม (ไม่ให้พิมพ์ยืนยันแล้วค่อยมาเจอว่าไม่มี backup)
export async function executeRun(env: TargetEnv, apply: boolean, deps: RunDeps): Promise<number> {
    if (env === "prod" && apply) {
        const backup = deps.checkBackup();
        if (!backup.ok) {
            deps.log(`refused: ${backup.reason}`);
            return 1;
        }
        if (!deps.isTTY) {
            deps.log("refused: writing to prod needs an interactive terminal to confirm");
            return 1;
        }
        if (!isProdConfirmed(await deps.ask(`This writes to PRODUCTION. Type "${PROD_CONFIRM_WORD}" to continue: `))) {
            deps.log("refused: confirmation did not match — nothing was written");
            return 1;
        }
    }
    for (const step of planSteps(apply)) {
        deps.log(`--- ${step.label} ---`);
        const code = await deps.runStep(step);
        if (code !== 0) {
            deps.log(`${step.label} failed (exit ${code})${step.label === "apply" ? " — verification skipped" : ""}`);
            return code;
        }
    }
    return 0;
}
