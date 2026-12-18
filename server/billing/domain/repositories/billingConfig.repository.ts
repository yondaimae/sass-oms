import {BillingConfigEntity, InvoiceOrientationType} from "@/server/billing/domain/entities/billingConfig.entity";
import {
    IResponseListBillingConfig,
    RequestListBillingConfigCommand
} from "@/server/billing/applications/dto/billingConfig.dto";

export interface IBillingConfigRepository {
    list(request: RequestListBillingConfigCommand): Promise<IResponseListBillingConfig>;

    create(data: BillingConfigEntity): Promise<BillingConfigEntity | null>;

    update(command: BillingConfigEntity): Promise<BillingConfigEntity | null>;

    softDelete(id: string, workSpaceId: string): Promise<BillingConfigEntity | null>;

    findByWorkSpaceId(workSpaceId: string): Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType }>;

    findWorkSpaceExist(workSpaceId: string): Promise<boolean>
}
