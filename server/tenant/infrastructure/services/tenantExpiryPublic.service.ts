import {ITenantExpiryRepository as IAuthTenantExpiryContract} from "@/server/auth/domain/contracts/tenantExpiry.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {TenantExpiryCheckUseCase} from "@/server/tenant/applications/tenant-expiry-check/tenantExpiryCheck.usecase";
import {ITenantTrialRepository as IAuthTenantTrialContract} from "@/server/auth/domain/contracts/tenantTrial.repository";
import {TenantTrialEndUseCase} from "@/server/tenant/applications/tenant-trial-end/tenantTrialEnd.usecase";

export class TenantExpiryPublicService implements IAuthTenantExpiryContract, IAuthTenantTrialContract {
    constructor(
        private readonly tenantExpiryCheckUseCase: TenantExpiryCheckUseCase,
        private readonly tenantTrialEndUseCase: TenantTrialEndUseCase,
    ) {
    }

    checkExpired(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.tenantExpiryCheckUseCase.handle({workSpaceId}, traceId, audit);
    }

    // C2 — alias ของกล่องจดหมายเดียวกันยืนยันไปก่อน ดู docs/feature/auth/email-confirmation-and-trial-block.md
    endTrialIfTrialing(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.tenantTrialEndUseCase.handle({workSpaceId}, traceId, audit);
    }
}
