import {ISlipRepository} from "@/server/billing/domain/repositories/slip.repository";
import {ISlipStorageRepository} from "@/server/billing/domain/contracts/slipStorage.repository";
import {IResponseListSlip, RequestListSlipCommand} from "@/server/billing/applications/dto/slip.dto";
import {isOwnedSlipPath} from "@/server/billing/domain/services/slipPath.service";
import {SLIP_BUCKET} from "@/server/share/constants/storageBuckets";

const SIGNED_URL_EXPIRES_IN = 3600;

export class SlipListOrchestrator {
    constructor(
        private readonly slipRepository: ISlipRepository,
        private readonly storageRepository: ISlipStorageRepository,
    ) {}

    public async execute(command: RequestListSlipCommand): Promise<IResponseListSlip> {
        const result = await this.slipRepository.list(command);
        const workSpaceId = command.filter?.workSpaceId ?? '';
        // sign เฉพาะสลิปใน namespace ของ workspace นี้ — path อื่นที่ค้างอยู่ใน DB คืน slipUrl ว่าง ดู
        // docs/fix/storage/storage-path-ownership.md Rule E
        const dataWithSignedUrls = await Promise.all(
            result.data.map(async (slip) => ({
                ...slip,
                slipUrl: isOwnedSlipPath(slip.slipUrl, workSpaceId)
                    ? await this.storageRepository.createSignedUrl(slip.slipUrl, SLIP_BUCKET, SIGNED_URL_EXPIRES_IN)
                    : '',
            })),
        );
        return {total: result.total, data: dataWithSignedUrls};
    }
}
