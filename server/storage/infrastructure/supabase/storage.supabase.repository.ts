import {IStorageRepository, StorageSignedUrlResult} from "@/server/storage/domain/repositories/storage.repository";
import {StorageEntity} from "@/server/storage/domain/entities/storage.entity";
import {StorageDeleteError, StorageUploadError} from "@/server/storage/domain/errors/storage.error";
import {supabaseAdmin} from "@/server/share/libs/supabase/admin";
import {DetectedImage} from "@/server/storage/domain/services/storageFileGuard.service";

export class StorageSupabaseRepository implements IStorageRepository {
    async upload(file: File, bucket: string, folder: string, scopeId: string, image: DetectedImage): Promise<StorageEntity | null> {
        const uniqueId = Math.random().toString(36).slice(2, 10);
        const path = `${folder}/${scopeId}/${Date.now()}-${uniqueId}.${image.ext}`;

        const {data, error} = await supabaseAdmin.storage
            .from(bucket)
            .upload(path, file, {
                contentType: image.mime,
                upsert: false,
            });

        if (error) throw new Error(error.message);
        if (!data) return null;
        const publicUrl = this.getPublicUrl(data.path, bucket);
        return StorageEntity.create({
            path: data.path,
            publicUrl,
            bucket,
            mimeType: image.mime,
            size: file.size,
        });
    }

    async delete(path: string, bucket: string): Promise<void> {
        const {error} = await supabaseAdmin.storage.from(bucket).remove([path]);
        if (error) throw new StorageDeleteError();
    }

    async deleteMany(paths: string[], bucket: string): Promise<void> {
        if (paths.length === 0) return;
        const {error} = await supabaseAdmin.storage.from(bucket).remove(paths);
        if (error) throw new StorageDeleteError();
    }

    getPublicUrl(path: string, bucket: string): string {
        const {data} = supabaseAdmin.storage.from(bucket).getPublicUrl(path);
        return data.publicUrl;
    }

    async createSignedUrl(path: string, bucket: string, expiresIn: number): Promise<string> {
        const {data, error} = await supabaseAdmin.storage.from(bucket).createSignedUrl(path, expiresIn);
        if (error || !data) throw new StorageUploadError();
        return data.signedUrl;
    }

    async createSignedUrls(paths: string[], bucket: string, expiresIn: number): Promise<StorageSignedUrlResult[]> {
        if (paths.length === 0) return [];
        const {data, error} = await supabaseAdmin.storage.from(bucket).createSignedUrls(paths, expiresIn);
        if (error || !data) throw new StorageUploadError();
        return data.map((item) => ({path: item.path ?? '', signedUrl: item.error ? null : item.signedUrl}));
    }
}
