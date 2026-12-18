import {assertAllowedBucket} from "@/server/storage/domain/services/storageScope.service";
import {IStorageRepository} from "@/server/storage/domain/repositories/storage.repository";

export class StorageCreateSignedUrlOrchestrator {
    constructor(private readonly storageRepository: IStorageRepository) {
    }

    async execute(path: string, bucket: string, expiresIn: number) {
        assertAllowedBucket(bucket);
        return this.storageRepository.createSignedUrl(path, bucket, expiresIn);
    }
}
