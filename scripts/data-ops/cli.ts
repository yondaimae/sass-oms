import {ChildProcess, execFileSync, spawn} from "child_process";
import {chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import path from "path";
import {fileURLToPath} from "url";
import {createInterface} from "readline/promises";
import {parse} from "dotenv";
import {BACKUP_MARKER_FILE, backupDirName, backupMarker, findFreshBackup} from "./backupGate";
import {createLineFilter} from "./outputFilter";
import {assertSshTarget, parseDeployVersion, sortTagsNewestFirst, suggestTag} from "./sourceVersion";
import {executeRun, Step} from "./plan";
import {DATA_SCRIPTS, isDataScriptName} from "./registry";
import {
    buildChildEnv,
    DataOpsError,
    describeTarget,
    envFileName,
    loadEnvFile,
    parseTargetEnv,
    inheritedBaseEnv,
    resolveTarget,
    TARGET_ENVS,
    TargetEnv,
} from "./targetEnv";

/**
 * รันสคริปต์ข้อมูล/backup จากเครื่อง dev กับ environment ที่เลือก — เรียกผ่าน Makefile:
 *   make backup [ENV=<env>] [YES=1] [VERSION=v<x.y.z>] → backup --env <env|""> --yes <1|""> --version <tag|""> (ว่าง = ถาม)
 *   make <script> ENV=<env> [APPLY=1]       → run <script> --env <env> [--apply]
 * กติกาทั้งหมดดู docs/feature/ops/data-script-runner.md และขั้นตอนใน docs/deploy/production-runbook.md
 * ไม่อ่าน process.env ของตัวเองเป็นค่าเชื่อมต่อ (Makefile export ค่าจาก .env มา) — ทุกอย่างมาจาก .env.<env>
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BACKUPS = path.join(ROOT, "backups");
const BACKUP_SCRIPT = path.join(ROOT, "scripts/backup/backup-db.sh");
const TSX = path.join(ROOT, "node_modules/.bin/tsx");
const AGE_RECIPIENT = /^age1[0-9a-z]{58}$/;

const log = (message: string) => console.log(`[data-ops] ${message}`);

interface Args {
    command: "backup" | "run";
    script?: string;
    env?: TargetEnv; // backup: undefined = ถาม
    apply: boolean;
    yes?: boolean;
    version?: string;
}

function parseArgs(argv: string[]): Args {
    const [command, ...rest] = argv;
    const envIndex = rest.indexOf("--env");
    const envValue = envIndex === -1 ? undefined : rest[envIndex + 1];
    const value = (name: string) => {
        const i = rest.indexOf(`--${name}`);
        return i === -1 ? "" : (rest[i + 1] ?? "").trim();
    };
    if (command === "backup") {
        const yes = value("yes");
        if (yes !== "" && yes !== "1") throw new DataOpsError(`YES must be 1 (got "${yes.slice(0, 20)}")`);
        const version = value("version");
        if (version !== "" && !/^v\d+\.\d+\.\d+$/.test(version)) throw new DataOpsError(`VERSION must be a release tag like v0.8.0 (got "${version.slice(0, 20)}")`);
        return {command, env: envValue ? parseTargetEnv(envValue) : undefined, apply: false, yes: yes === "1", version: version || undefined};
    }
    if (command === "run") {
        const script = rest[0];
        if (!isDataScriptName(script)) {
            throw new DataOpsError(`unknown data script "${script ?? ""}" — registered: ${Object.keys(DATA_SCRIPTS).join(", ")}`);
        }
        return {command, script, env: parseTargetEnv(envValue), apply: rest.includes("--apply")};
    }
    throw new DataOpsError("usage: cli.ts backup [--env <env>] [--yes 1] [--version v<x.y.z>] | cli.ts run <script> --env <env> [--apply]");
}

// ref ของ env อื่นที่มีไฟล์อยู่ — ใช้กัน .env.prod ชี้ project เดียวกับ dev/staging (อ่านแค่ DATA_OPS_PROJECT_REF)
function otherProjectRefs(env: TargetEnv): Partial<Record<TargetEnv, string>> {
    const refs: Partial<Record<TargetEnv, string>> = {};
    for (const other of TARGET_ENVS) {
        const file = path.join(ROOT, envFileName(other));
        if (other === env || !existsSync(file)) continue;
        const ref = parse(readFileSync(file)).DATA_OPS_PROJECT_REF?.trim();
        if (ref) refs[other] = ref;
    }
    return refs;
}

function loadTarget(env: TargetEnv, required: readonly string[]) {
    const values = loadEnvFile(ROOT, env);
    const target = resolveTarget(env, values, required, otherProjectRefs(env));
    return {values, target};
}

// stdout/stderr ของ child ผ่านตัวกรอง prisma:query — stdin ไม่ต่อ (สคริปต์ข้อมูลไม่ถามอะไร)
function runProcess(command: string, args: string[], env: Record<string, string>): Promise<number> {
    return new Promise((resolve) => {
        const child = spawn(command, args, {cwd: ROOT, env: env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"]});
        const out = createLineFilter((text) => process.stdout.write(text));
        const err = createLineFilter((text) => process.stderr.write(text));
        child.stdout.setEncoding("utf8").on("data", (chunk: string) => out.push(chunk));
        child.stderr.setEncoding("utf8").on("data", (chunk: string) => err.push(chunk));
        child.on("error", () => resolve(127));
        child.on("close", (code) => {
            out.end();
            err.end();
            resolve(code ?? 1);
        });
    });
}

function readBackupCandidates(env: TargetEnv) {
    if (!existsSync(BACKUPS)) return [];
    return readdirSync(BACKUPS, {withFileTypes: true})
        .filter((entry) => entry.isDirectory() && entry.name.startsWith(`${env}-`))
        .map((entry) => {
            let marker: unknown = null;
            try {
                marker = JSON.parse(readFileSync(path.join(BACKUPS, entry.name, BACKUP_MARKER_FILE), "utf8"));
            } catch {
                // ไม่มี marker = backup ไม่สำเร็จ/ไม่สมบูรณ์
            }
            return {dir: entry.name, marker};
        });
}

async function ask(question: string): Promise<string> {
    const rl = createInterface({input: process.stdin, output: process.stdout});
    try {
        return await rl.question(question);
    } finally {
        rl.close();
    }
}

async function runScript(args: Args): Promise<number> {
    const script = DATA_SCRIPTS[args.script as keyof typeof DATA_SCRIPTS];
    const env = args.env!;
    const {values, target} = loadTarget(env, script.requires);
    log(describeTarget(target, args.script!, args.apply ? "apply" : "dry-run"));
    const childEnv = buildChildEnv(process.env, values, ROOT, env);

    const code = await executeRun(env, args.apply, {
        checkBackup: () => {
            const result = findFreshBackup(readBackupCandidates(env), target, new Date());
            if (result.ok) log(`backup ok: backups/${result.dir} (${result.ageMinutes} min old)`);
            return result;
        },
        isTTY: Boolean(process.stdin.isTTY),
        ask,
        runStep: (step: Step) => runProcess(TSX, [script.file, ...step.args], childEnv),
        log,
    });
    log(code === 0 ? (args.apply ? "done — verification passed" : "dry-run done — nothing was written") : `finished with exit ${code}`);
    return code;
}

// tar | age -r <recipient> — ไฟล์ที่ไม่เข้ารหัสไม่ออกจาก .partial (ลบทิ้งหลังเข้ารหัส)
function encryptDir(source: string, output: string, recipient: string, env: Record<string, string>): Promise<number> {
    return new Promise((resolve) => {
        const tar: ChildProcess = spawn("tar", ["-C", source, "-cf", "-", "."], {env: env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "inherit"]});
        const age: ChildProcess = spawn("age", ["-r", recipient, "-o", output], {env: env as NodeJS.ProcessEnv, stdio: ["pipe", "inherit", "inherit"]});
        tar.stdout!.pipe(age.stdin!);
        let tarCode: number | null = null;
        tar.on("error", () => resolve(127));
        age.on("error", () => resolve(127));
        tar.on("close", (code: number | null) => {
            tarCode = code ?? 1;
        });
        age.on("close", (code: number | null) => resolve(tarCode === 0 && code === 0 ? 0 : 1));
    });
}

const isTTY = () => Boolean(process.stdin.isTTY);
const git = (...args: string[]) => execFileSync("git", args, {cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, GIT_TERMINAL_PROMPT: "0"}});

interface SourceApp {
    version: string;
    revision: string;
    source: "image-labels" | "git-ls-remote" | "answered" | "none";
}

// prod: label ของ image ที่ web-1/web-2 รันอยู่บน VPS (ssh $DEPLOY_SSH 'make version') — อ่านไม่ได้ = null (ถามต่อ)
function readProdVersion(values: Record<string, string>): { version: string; revision: string } | null {
    const target = values.DEPLOY_SSH?.trim();
    if (!target) {
        log("DEPLOY_SSH is not set in .env.prod — cannot read the deployed version from the VPS");
        return null;
    }
    assertSshTarget(target);
    try {
        const output = execFileSync("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", target, "cd ~/deployment && make -s version"],
            {encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "ignore"]});
        return parseDeployVersion(output);
    } catch (error) {
        log(`could not read the deployed version over ssh (${error instanceof DataOpsError ? error.message : "ssh failed"})`);
        return null;
    }
}

function tagRevision(tag: string): string {
    try {
        return git("rev-parse", "--verify", "--quiet", `${tag}^{commit}`).trim();
    } catch {
        throw new DataOpsError(`${tag} is not a tag in this repo — git fetch --tags origin`);
    }
}

// migration ที่ DB apply แล้ว (อ่านอย่างเดียว) → tag ใหม่สุดที่ prisma/migrations ตรงกันพอดี (ค่า default ของคำถาม)
async function suggestDeployedTag(childEnv: Record<string, string>): Promise<string | null> {
    let applied: string;
    try {
        applied = execFileSync("bash", [BACKUP_SCRIPT, "--list-migrations"], {cwd: ROOT, env: childEnv as NodeJS.ProcessEnv, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]});
    } catch {
        return null;
    }
    const tags = sortTagsNewestFirst(git("tag", "-l", "v*").split("\n").map((t) => t.trim()).filter(Boolean));
    const migrationsOf = (tag: string) => git("ls-tree", "--name-only", `${tag}^{commit}:prisma/migrations`).split("\n").filter((m) => /^\d{14}_/.test(m));
    return suggestTag(tags, migrationsOf, applied.split("\n").map((m) => m.trim()).filter(Boolean));
}

async function sourceApp(env: TargetEnv, values: Record<string, string>, args: Args, childEnv: Record<string, string>): Promise<SourceApp> {
    if (env === "dev") return {version: "none", revision: "none", source: "none"};
    if (env === "staging") {
        // Vercel deploy branch staging อัตโนมัติ — commit ปลายของ origin/staging = สิ่งที่รันอยู่
        try {
            const revision = git("ls-remote", "origin", "refs/heads/staging").split(/\s+/)[0];
            if (/^[0-9a-f]{40}$/.test(revision)) return {version: "staging", revision, source: "git-ls-remote"};
        } catch {
            // ตกไปถาม
        }
        log("could not read origin/staging — recording the version as unknown");
        return {version: "unknown", revision: "unknown", source: "none"};
    }
    const deployed = readProdVersion(values);
    if (deployed) {
        if (args.version && args.version !== deployed.version) log(`VERSION=${args.version} ignored — the VPS runs ${deployed.version}`);
        return {...deployed, source: "image-labels"};
    }
    let tag = args.version;
    if (!tag) {
        const suggested = await suggestDeployedTag(childEnv);
        if (!isTTY()) {
            throw new DataOpsError(`cannot read the deployed version — pass VERSION=v<x.y.z>${suggested ? ` (database migrations match ${suggested})` : ""}`);
        }
        for (; ;) {
            tag = (await ask(`App version deployed on prod?${suggested ? ` [${suggested}]` : ""}: `)).trim() || suggested || "";
            if (/^v\d+\.\d+\.\d+$/.test(tag)) break;
            log("answer a release tag like v0.8.0");
        }
    }
    return {version: tag, revision: tagRevision(tag), source: "answered"};
}

async function chooseEnv(args: Args): Promise<TargetEnv> {
    if (args.env) return args.env;
    if (!isTTY()) throw new DataOpsError("not running in a terminal — pass ENV=prod|staging|dev (and YES=1)");
    for (; ;) {
        const answer = (await ask("Environment? [prod] / staging / dev: ")).trim() || "prod";
        if ((TARGET_ENVS as readonly string[]).includes(answer)) return answer as TargetEnv;
        log(`answer one of ${TARGET_ENVS.join(", ")}`);
    }
}

async function backup(args: Args): Promise<number> {
    const env = await chooseEnv(args);
    const prod = env === "prod";
    const {values, target} = loadTarget(env, prod ? ["BACKUP_AGE_RECIPIENT"] : []);
    if (prod && !AGE_RECIPIENT.test(values.BACKUP_AGE_RECIPIENT.trim())) {
        throw new DataOpsError(".env.prod: BACKUP_AGE_RECIPIENT must be an age public key (age1…)");
    }
    // backup-db.sh ต้องการแค่ DB_URL + ที่มา — ไม่ส่ง key เข้ารหัส/ค่าอื่นของ .env.<env>
    const baseEnv = {...inheritedBaseEnv(process.env), DB_URL: values.DIRECT_URL};
    const app = await sourceApp(env, values, args, baseEnv);
    const appLabel = app.source === "none" ? "app version not recorded" : `app ${app.version}${/^[0-9a-f]{40}$/.test(app.revision) ? ` @ ${app.revision.slice(0, 7)}` : ""} (${app.source})`;
    log(`${describeTarget(target, "backup", prod ? "read-only, age-encrypted" : "read-only")} — ${appLabel}`);
    if (!args.yes) {
        if (!isTTY()) throw new DataOpsError("not running in a terminal — pass YES=1 to confirm");
        if (!/^y(es)?$/i.test((await ask("Continue? [y/N]: ")).trim())) {
            log("stopped — nothing was done");
            return 1;
        }
    }

    const now = new Date();
    const name = backupDirName(env, now);
    const finalDir = path.join(BACKUPS, name);
    const workDir = prod ? `${finalDir}.partial` : finalDir;
    mkdirSync(BACKUPS, {recursive: true, mode: 0o700});
    mkdirSync(workDir, {mode: 0o700});
    const childEnv = {...baseEnv, SOURCE_ENV: env, APP_VERSION: app.version, APP_REVISION: app.revision, APP_VERSION_SOURCE: app.source};
    const fail = (message: string) => {
        log(message);
        rmSync(workDir, {recursive: true, force: true});
        if (prod) rmSync(finalDir, {recursive: true, force: true});
        return 1;
    };

    if (await runProcess("bash", [BACKUP_SCRIPT, workDir], childEnv) !== 0) return fail("backup failed — nothing kept");

    if (prod) {
        mkdirSync(finalDir, {mode: 0o700});
        if (await encryptDir(workDir, path.join(finalDir, "backup.tar.age"), values.BACKUP_AGE_RECIPIENT.trim(), childEnv) !== 0) {
            return fail("encryption failed — nothing kept");
        }
        // manifest มีแค่จำนวนตาราง/แถว/เวอร์ชัน (ไม่มีข้อมูล) เก็บไว้อ่านได้โดยไม่ต้องถอดรหัส
        copyFileSync(path.join(workDir, "manifest.txt"), path.join(finalDir, "manifest.txt"));
        rmSync(workDir, {recursive: true, force: true});
    }
    // marker เขียนท้ายสุด = backup สำเร็จครบ (Rule D อ่านไฟล์นี้)
    writeFileSync(path.join(finalDir, BACKUP_MARKER_FILE), `${JSON.stringify(backupMarker(target, now, prod), null, 2)}\n`, {mode: 0o600});
    chmodSync(finalDir, 0o700);
    log(`backup saved: backups/${name}${prod ? " (backup.tar.age — decrypt with the age private key from the password manager)" : ""}`);
    return 0;
}

async function main(): Promise<number> {
    const args = parseArgs(process.argv.slice(2));
    return args.command === "backup" ? backup(args) : runScript(args);
}

main()
    .then((code) => {
        process.exitCode = code;
    })
    .catch((error: unknown) => {
        // DataOpsError ไม่มีค่า secret ในข้อความ — error อื่นพิมพ์แค่ชนิด (ข้อความอาจมี URL)
        log(error instanceof DataOpsError ? `error: ${error.message}` : `unexpected error (${error instanceof Error ? error.name : "unknown"})`);
        process.exitCode = 1;
    });

