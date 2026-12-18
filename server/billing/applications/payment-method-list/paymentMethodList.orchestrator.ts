import {IPaymentMethodRepository} from "@/server/billing/domain/repositories/paymentMethod.repository";
import {IPaymentMethodStorageRepository} from "@/server/billing/domain/contracts/paymentMethodStorage.repository";
import {
    IResponseListPaymentMethod,
    RequestListPaymentMethodCommand
} from "@/server/billing/applications/dto/paymentMethod.dto";
import {isOwnedQrImagePath} from "@/server/billing/domain/services/paymentMethodQrImage.service";
import {WORKSPACE_BUCKET} from "@/server/share/constants/storageBuckets";

const SIGNED_URL_EXPIRES_IN = 3600;

export class PaymentMethodListOrchestrator {
    constructor(
        private readonly paymentMethodRepository: IPaymentMethodRepository,
        private readonly storageRepository: IPaymentMethodStorageRepository,
    ) {
    }

    public async execute(command: RequestListPaymentMethodCommand): Promise<IResponseListPaymentMethod> {
        const result = await this.paymentMethodRepository.list(command);
        const workSpaceId = command.filter?.workSpaceId ?? '';
        const data = await Promise.all(
            result.data.map(async (item) => {
                if (!item.qrImagePath) return item;
                // sign เฉพาะ QR ใน namespace ของ workspace นี้ ด้วย WORKSPACE_BUCKET เสมอ (ไม่ใช้ bucket ใน DB) ดู
                // docs/fix/storage/storage-path-ownership.md Rule E
                if (!isOwnedQrImagePath(item.qrImagePath, workSpaceId)) {
                    return {...item, qrImageUrl: null};
                }
                return {
                    ...item,
                    qrImageUrl: await this.storageRepository.createSignedUrl(
                        item.qrImagePath,
                        WORKSPACE_BUCKET,
                        SIGNED_URL_EXPIRES_IN,
                    ),
                };
            }),
        );
        return {total: result.total, data};
    }
}
