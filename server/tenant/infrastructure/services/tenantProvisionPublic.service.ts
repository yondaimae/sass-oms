import {ITenantRepository as IAuthTenantContract} from "@/server/auth/domain/contracts/tenant.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {TenantCreateCommand} from "@/server/tenant/applications/tenant-create/tenantCreate.orchestrator";
import {TenantCreateUseCase} from "@/server/tenant/applications/tenant-create/tenantCreate.usecase";

// สร้าง tenant ตอน signup — ผูก tx ของ signup ผ่าน tenantProvisionPublicService(tx) ดู
// docs/fix/architecture/auth-cross-domain-public-services.md
export class TenantProvisionPublicService implements IAuthTenantContract {
    constructor(private readonly tenantCreateUseCase: TenantCreateUseCase) {
    }

    create(props: TenantCreateCommand) {
        const {traceId, audit} = getAuditContext();
        return this.tenantCreateUseCase.handle(props, traceId, audit);
    }
}
