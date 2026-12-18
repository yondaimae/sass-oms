export interface IPaymentMethodStorageRepository {
    createSignedUrl(path: string, bucket: string, expiresIn: number): Promise<string>;

    delete(path: string, bucket: string): Promise<void>;
}
