import {SlipEntity, SlipProps} from "@/server/billing/domain/entities/slip.entity";
import {IResponseListSlip, RequestListSlipCommand} from "@/server/billing/applications/dto/slip.dto";

export interface SlipCreateData {
    invoiceId: string;
    amount: number;
    paymentDate: Date;
    slipUrl: string;
    note?: string | null;
}

export interface SlipUpdateData {
    amount?: number;
    paymentDate?: Date;
    note?: string | null;
    slipUrl?: string;
}

export interface ISlipRepository {
    create(data: SlipCreateData): Promise<SlipEntity>;
    findById(id: string, workSpaceId: string): Promise<SlipEntity | null>;
    list(command: RequestListSlipCommand): Promise<IResponseListSlip>;
    update(id: string, workSpaceId: string, data: SlipUpdateData): Promise<SlipEntity | null>;
    softDelete(id: string, workSpaceId: string): Promise<SlipEntity | null>;
    findLatestByInvoiceIds(invoiceIds: string[], workSpaceId: string): Promise<SlipEntity[]>;
}

export type {SlipProps};
