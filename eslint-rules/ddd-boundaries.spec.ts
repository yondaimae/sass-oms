import path from 'node:path';
import {Rule, RuleTester} from 'eslint';
import dddBoundaries from './ddd-boundaries.mjs';

// กติกาว่า domain หนึ่งเข้าถึงอีก domain ได้ทางไหน (CLAUDE.md § ESLint Guard) — ดู
// docs/fix/architecture/ddd-boundaries-lint-gaps.md
// .mjs ไม่มี type ของ ESLint — TS infer meta.type เป็น string จึงต้อง cast เป็น RuleModule
const rule = dddBoundaries.rules['no-cross-domain-import'] as unknown as Rule.RuleModule;
const file = (relative: string) => path.join(process.cwd(), relative);

const ruleTester = new RuleTester({
    languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
});

ruleTester.run('ddd-boundaries/no-cross-domain-import', rule, {
    valid: [
        // --- Rule A: container → Public Service factory / Handlers factory / domain events ---
        {
            name: 'Rule A: container may import another domain\'s Public Service factory',
            filename: file('server/billing/di/billing.container.ts'),
            code: "import {roomPublicService} from '@/server/rooms/di/roomPublic.container';",
        },
        {
            name: 'Rule A: container may import another domain\'s event-handler factory',
            filename: file('server/tenant/di/tenant.container.ts'),
            code: "import {planPurchaseNotificationHandlers} from '@/server/notification/di/notificationHandlers.container';",
        },
        {
            name: 'Rule A: any file may import another domain\'s published domain events',
            filename: file('server/billing/di/billing.container.ts'),
            code: "import {MeterRecordSavedEvent} from '@/server/meter/domain/events/meterRecordSaved.event';",
        },
        {
            name: 'Rule A: auth DI container importing another domain *Public.container is allowed (C2)',
            filename: file('server/auth/di/auth.container.ts'),
            code: "import {tenantProvisionPublicService} from '@/server/tenant/di/tenantProvisionPublic.container';",
        },
        // --- Rule B: action → share only ---
        {
            name: 'Rule B: action may use the shared authorized action context',
            filename: file('server/billing/infrastructure/actions/billingConfigRead.action.ts'),
            code: "import {getAuthorizedActionContext} from '@/server/share/libs/actionContext';",
        },
        // --- Rule C: share allowlist ---
        {
            name: 'Rule C: share/libs/actionContext.ts may import auth\'s authorize container',
            filename: file('server/share/libs/actionContext.ts'),
            code: "import {authorizedHelper} from '@/server/auth/di/authorize.container';",
        },
        {
            name: 'Rule C: share/libs/adminActionContext.ts may import the platformAdmin container',
            filename: file('server/share/libs/adminActionContext.ts'),
            code: "import {platformAdminContainer} from '@/server/platformAdmin/di/platformAdmin.container';",
        },
        {
            name: 'Rule C: the spec of an allowlisted share file inherits that file\'s allowlist',
            filename: file('server/share/libs/adminActionContext.spec.ts'),
            code: "import {NotPlatformAdminError} from '@/server/platformAdmin/domain/errors/platformAdmin.error';",
        },
        // --- regression: behaviour that must not change ---
        {
            name: 'regression: same-domain import',
            filename: file('server/billing/applications/x/x.orchestrator.ts'),
            code: "import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';",
        },
        {
            name: 'regression: import from share and logger',
            filename: file('server/billing/applications/x/x.usecase.ts'),
            code: "import {x} from '@/server/share/libs/withTrace'; import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';",
        },
        {
            name: 'regression: Public Service may implement another domain\'s contract',
            filename: file('server/rooms/infrastructure/services/roomPublic.service.ts'),
            code: "import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';",
        },
        {
            name: 'regression: non-server import is ignored',
            filename: file('server/billing/applications/x/x.orchestrator.ts'),
            code: "import {z} from 'zod';",
        },
    ],
    invalid: [
        // --- Rule A ---
        {
            // C2 — ไม่มี legacy allowlist อีกแล้ว ดู docs/fix/architecture/auth-cross-domain-public-services.md
            name: 'Rule A: auth DI container importing another domain prisma repository is an error (C2)',
            filename: file('server/auth/di/auth.container.ts'),
            code: "import {TenantPrismaRepository} from '@/server/tenant/infrastructure/prisma/tenant.prisma.repository';",
            errors: [{messageId: 'crossDomainInContainer'}],
        },
        {
            name: 'Rule A: authorize container importing users membership repository is an error (C2)',
            filename: file('server/auth/di/authorize.container.ts'),
            code: "import {MemberShipPrismaRepository} from '@/server/users/infrastructure/memberShip.prisma.repository';",
            errors: [{messageId: 'crossDomainInContainer'}],
        },
        {
            name: 'Rule A: flags a repository imported from outside the prisma folder (gap 1)',
            filename: file('server/rooms/di/room.container.ts'),
            code: "import {MemberShipPrismaRepository} from '@/server/users/infrastructure/memberShip.prisma.repository';",
            errors: [{messageId: 'crossDomainInContainer'}],
        },
        {
            name: 'Rule A: flags a non-Public, non-Handlers container of another domain (gap 2)',
            filename: file('server/tenant/di/tenant.container.ts'),
            code: "import {x} from '@/server/notification/di/notification.container';",
            errors: [{messageId: 'crossDomainInContainer'}],
        },
        {
            name: 'Rule A: flags another domain\'s use case imported into a container',
            filename: file('server/billing/di/billing.container.ts'),
            code: "import {RoomFindExistUseCase} from '@/server/rooms/applications/room-find-exist/roomFindExist.usecase';",
            errors: [{messageId: 'crossDomainInContainer'}],
        },
        {
            name: 'Rule A: flags a Public Service class imported instead of its factory',
            filename: file('server/billing/di/billing.container.ts'),
            code: "import {StoragePublicService} from '@/server/storage/infrastructure/services/storagePublic.service';",
            errors: [{messageId: 'crossDomainInContainer'}],
        },
        {
            name: 'Rule A: still flags another domain\'s Prisma repository in a container',
            filename: file('server/billing/di/billing.container.ts'),
            code: "import {RoomPrismaRepository} from '@/server/rooms/infrastructure/prisma/room.prisma.repository';",
            errors: [{messageId: 'crossDomainInContainer'}],
        },
        // --- Rule B ---
        {
            name: 'Rule B: flags an action importing auth\'s authorize container (gap 3)',
            filename: file('server/billing/infrastructure/actions/x.action.ts'),
            code: "import {authorizedHelper} from '@/server/auth/di/authorize.container';",
            errors: [{messageId: 'crossDomainInAction'}],
        },
        {
            name: 'Rule B: flags an action importing auth\'s full container',
            filename: file('server/platformAdmin/infrastructure/actions/x.action.ts'),
            code: "import {authContainer} from '@/server/auth/di/auth.container';",
            errors: [{messageId: 'crossDomainInAction'}],
        },
        // --- Rule C ---
        {
            name: 'Rule C: flags share importing a domain outside the allowlist (gap 4)',
            filename: file('server/share/libs/onboardingChecklist.ts'),
            code: "import {IResponseOnboardingChecklistStatus} from '@/server/billing/applications/dto/onboardingChecklist.dto';",
            errors: [{messageId: 'crossDomainInShare'}],
        },
        {
            name: 'Rule C: an allowlisted share file may not import other targets',
            filename: file('server/share/libs/actionContext.ts'),
            code: "import {billingContainer} from '@/server/billing/di/billing.container';",
            errors: [{messageId: 'crossDomainInShare'}],
        },
        {
            name: 'Rule C: a spec in share does not get an allowlist its subject file lacks',
            filename: file('server/share/libs/error-mapper.spec.ts'),
            code: "import {TooManyAuthAttemptsError} from '@/server/auth/domain/errors/auth.error';",
            errors: [{messageId: 'crossDomainInShare'}],
        },
        // --- Rule D ---
        {
            name: 'Rule D: flags a cross-domain dynamic import (gap 5)',
            filename: file('server/billing/applications/x/x.orchestrator.ts'),
            code: "export async function load() { return import('@/server/rooms/infrastructure/prisma/room.prisma.repository'); }",
            errors: [{messageId: 'crossDomain'}],
        },
        // --- regression ---
        {
            name: 'regression: orchestrator importing another domain\'s repository interface',
            filename: file('server/billing/applications/x/x.orchestrator.ts'),
            code: "import {IRoomRepository} from '@/server/rooms/domain/repositories/room.repository';",
            errors: [{messageId: 'crossDomain'}],
        },
        {
            name: 'regression: Public Service importing another domain\'s repository (contracts only)',
            filename: file('server/rooms/infrastructure/services/roomPublic.service.ts'),
            code: "import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';",
            errors: [{messageId: 'crossDomain'}],
        },
        {
            name: 'regression: cross-domain relative import',
            filename: file('server/billing/applications/x/x.orchestrator.ts'),
            code: "import {RoomEntity} from '../../../rooms/domain/entities/room.entity';",
            errors: [{messageId: 'crossDomain'}],
        },
    ],
});
