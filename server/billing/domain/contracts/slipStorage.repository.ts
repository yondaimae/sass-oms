export interface ISlipStorageSignedUrlResult {
    path: string;
    signedUrl: string | null;
}

export interface ISlipStorageRepository {
    createSignedUrl(path: string, bucket: string, expiresIn: number): Promise<string>;
    createSignedUrls(paths: string[], bucket: string, expiresIn: number): Promise<ISlipStorageSignedUrlResult[]>;
    delete(path: string, bucket: string): Promise<void>;
}
