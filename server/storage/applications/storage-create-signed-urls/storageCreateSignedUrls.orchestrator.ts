import {assertAllowedBucket} from "@/server/storage/domain/services/storageScope.service";
import {IStorageRepository} from "@/server/storage/domain/repositories/storage.repository";

export class StorageCreateSignedUrlsOrchestrator {
    constructor(private readonly storageRepository: IStorageRepository) {
    }

    async execute(paths: string[], bucket: string, expiresIn: number) {
        assertAllowedBucket(bucket);
        return this.storageRepository.createSignedUrls(paths, bucket, expiresIn);
    }
}
