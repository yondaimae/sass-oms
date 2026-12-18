import path from "node:path";

// "share" และ "logger" import ได้จากทุก domain — แต่ "share" เองถูกตรวจในฐานะผู้ import (ดู
// SHARE_ALLOWED_CROSS_DOMAIN_IMPORTS) ส่วน "logger" เป็น cross-cutting infra ที่ยกเว้นทั้งสองทิศทาง
const EXEMPT_DOMAINS = new Set(["share", "logger"]);

// เดิมมี legacy allowlist ยกเว้น container ที่ยัง import infrastructure ของ domain อื่นตรงๆ — ถูก
// migrate ไปใช้ Public Service ครบแล้ว (storage: docs/fix/storage/storage-path-ownership.md, auth:
// docs/fix/architecture/auth-cross-domain-public-services.md) ไม่มีข้อยกเว้นเหลืออีก ห้ามเพิ่มกลับ

// จุดกลางใน server/share ที่ตั้งใจให้ import domain อื่นได้ — ระบุคู่ "ไฟล์ต้นทาง → ปลายทาง" ทีละคู่ ห้ามเปิดทั้ง share
// (ไม่งั้น share กลายเป็นทางอ้อมให้ domain ใดก็ได้เข้าถึง internals ของ domain อื่น) ดู
// docs/fix/architecture/ddd-boundaries-lint-gaps.md
const SHARE_ALLOWED_CROSS_DOMAIN_IMPORTS = new Map([
    // จุดเดียวที่ authorize ทุก server action (getAuthorizedActionContext)
    ["server/share/libs/actionContext.ts", ["server/auth/di/authorize.container"]],
    // จุดเดียวที่ authorize platform-admin action (getPlatformAdminContext)
    ["server/share/libs/adminActionContext.ts", [
        "server/platformAdmin/di/platformAdmin.container",
        "server/platformAdmin/domain/errors/platformAdmin.error",
    ]],
]);

// container ข้าม domain ได้เฉพาะ factory ที่ domain เจ้าของตั้งใจเปิดเป็น public surface: Public Service
// (di/*Public.container.ts) และ event handler ที่ domain เจ้าของ event ผูกเข้า event bus (di/*Handlers.container.ts)
const CROSS_DOMAIN_CONTAINER_TARGET = /\/di\/[^/]+(Public|Handlers)\.container$/;

function toRepoRelative(absPath) {
    const normalized = absPath.replace(/\\/g, "/");
    const relative = normalized.includes("/server/") ? `server/${normalized.split("/server/").pop()}` : normalized;
    return relative.replace(/\.(ts|tsx|mjs|js)$/, "");
}

function extractDomain(absPath) {
    const match = absPath.replace(/\\/g, "/").match(/\/server\/([^/]+)\//);
    return match ? match[1] : null;
}

function resolveImportPath(source, filename, cwd) {
    if (source.startsWith("@/")) {
        return path.join(cwd, source.slice(2)).replace(/\\/g, "/");
    }
    if (source.startsWith(".")) {
        return path.resolve(path.dirname(filename), source).replace(/\\/g, "/");
    }
    return null;
}

const noCrossDomainImport = {
    meta: {
        type: "problem",
        docs: {
            description:
                "Guard DDD module boundaries: a domain may only reach another domain via its own domain/contracts interface, wired in di/<domain>.container.ts to that other domain's Public Service factory (or its event-handler factory), per CLAUDE.md § ESLint Guard, § Cross-Domain Dependency Injection, § Public Service Layer and § Domain Events.",
        },
        schema: [],
        messages: {
            crossDomain:
                'Cross-domain import from "{{importedDomain}}" is not allowed in server/{{currentDomain}}/{{layer}}. Define an I<Name>Repository contract in server/{{currentDomain}}/domain/contracts/ and inject the "{{importedDomain}}" implementation only inside server/{{currentDomain}}/di/*.container.ts (see CLAUDE.md § Cross-Domain Dependency Injection).',
            crossDomainInContainer:
                'server/{{currentDomain}}/{{layer}} imports "{{target}}". A DI container may only reach another domain through that domain\'s Public Service factory (server/{{importedDomain}}/di/*Public.container.ts) or event-handler factory (server/{{importedDomain}}/di/*Handlers.container.ts) — not its repositories, use cases, services or other containers (see CLAUDE.md § ESLint Guard).',
            crossDomainInAction:
                'Server action server/{{currentDomain}}/{{layer}} imports "{{target}}" from another domain. Actions must not import other domains — use getAuthorizedActionContext() / getPlatformAdminContext() from @/server/share/libs and this domain\'s own container (see CLAUDE.md § Server Action).',
            crossDomainInShare:
                'server/share/{{layer}} imports "{{target}}" from domain "{{importedDomain}}". server/share may only import other domains through the entries in SHARE_ALLOWED_CROSS_DOMAIN_IMPORTS — move the helper into the owning domain instead (see docs/fix/architecture/ddd-boundaries-lint-gaps.md).',
        },
    },
    create(context) {
        const filename = context.filename ?? context.getFilename();
        const normalizedFilename = filename.replace(/\\/g, "/");
        const currentDomain = extractDomain(normalizedFilename);
        if (!currentDomain || currentDomain === "logger") {
            return {};
        }

        const cwd = context.cwd ?? process.cwd();
        const isShare = currentDomain === "share";
        const isDiContainer = /\/di\/[^/]+\.container\.ts$/.test(normalizedFilename);
        const isAction = /\/infrastructure\/actions\//.test(normalizedFilename);
        const isPublicService = /\/infrastructure\/services\/[^/]+Public\.service\.ts$/.test(normalizedFilename);
        const repoRelativeFilename = `${toRepoRelative(normalizedFilename)}.ts`;
        const layer = normalizedFilename.split(`/server/${currentDomain}/`)[1] ?? "";

        function checkSource(node, source) {
            if (typeof source !== "string") return;
            const resolved = resolveImportPath(source, normalizedFilename, cwd);
            if (!resolved) return;

            const importedDomain = extractDomain(resolved);
            if (!importedDomain || importedDomain === currentDomain) return;
            if (EXEMPT_DOMAINS.has(importedDomain)) return;

            // Published domain events are the intentional pub/sub contract between domains.
            if (/\/domain\/events\//.test(resolved)) return;

            const target = toRepoRelative(resolved);
            const data = {importedDomain, currentDomain, layer, target};

            if (isShare) {
                // spec ของไฟล์ใน allowlist ใช้ allowlist เดียวกับไฟล์ที่มันทดสอบ (x.spec.ts → x.ts)
                const subjectFilename = repoRelativeFilename.replace(/\.spec\.ts$/, ".ts");
                const allowedTargets = SHARE_ALLOWED_CROSS_DOMAIN_IMPORTS.get(subjectFilename) ?? [];
                if (allowedTargets.includes(target)) return;
                context.report({node, messageId: "crossDomainInShare", data});
                return;
            }

            // di/<domain>.container.ts is the composition root — it may reach another domain only through
            // that domain's Public Service / event-handler factory (allowlist by target path, so a repository
            // placed outside infrastructure/prisma/ is still caught). No exceptions since C2.
            if (isDiContainer) {
                if (CROSS_DOMAIN_CONTAINER_TARGET.test(target)) return;
                context.report({node, messageId: "crossDomainInContainer", data});
                return;
            }

            if (isAction) {
                context.report({node, messageId: "crossDomainInAction", data});
                return;
            }

            // Public Service (infrastructure/services/*Public.service.ts) is allowed to declare
            // `implements` against another domain's own consumer contract — that IS the public
            // surface it exists to expose. Only domain/contracts/ is exempt here.
            if (isPublicService && /\/domain\/contracts\//.test(resolved)) return;

            context.report({node, messageId: "crossDomain", data});
        }

        return {
            ImportDeclaration(node) {
                checkSource(node, node.source.value);
            },
            ExportNamedDeclaration(node) {
                if (node.source) checkSource(node, node.source.value);
            },
            ExportAllDeclaration(node) {
                if (node.source) checkSource(node, node.source.value);
            },
            // dynamic import('...') — ตรวจเฉพาะ string literal (path ที่คำนวณตอน runtime ตรวจแบบ static ไม่ได้)
            ImportExpression(node) {
                if (node.source.type === "Literal") checkSource(node, node.source.value);
            },
        };
    },
};

export default {
    rules: {
        "no-cross-domain-import": noCrossDomainImport,
    },
};
