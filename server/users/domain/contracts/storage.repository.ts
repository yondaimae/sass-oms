export interface IStorageRepository {
    delete(path: string, bucket: string): Promise<void>;

    createSignedUrl(path: string, bucket: string, expiresIn: number): Promise<string>;
}
