import {StorageEntity} from "@/server/storage/domain/entities/storage.entity";
import {DetectedImage} from "@/server/storage/domain/services/storageFileGuard.service";

export interface StorageSignedUrlResult {
    path: string;
    signedUrl: string | null; // null = sign ไฟล์นี้ไม่สำเร็จ แต่ path อื่นใน batch เดียวกันยัง OK
}

export interface IStorageRepository {
    // image = ชนิดที่ตรวจจาก byte แล้ว — ใช้ตั้งนามสกุลและ contentType แทน file.name/file.type ของ client
    upload(file: File, bucket: string, folder: string, scopeId: string, image: DetectedImage): Promise<StorageEntity | null>;

    delete(path: string, bucket: string): Promise<void>;

    // ลบหลายไฟล์ใน 1 call (job เก็บกวาดไฟล์ค้าง)
    deleteMany(paths: string[], bucket: string): Promise<void>;

    getPublicUrl(path: string, bucket: string): string;

    createSignedUrl(path: string, bucket: string, expiresIn: number): Promise<string>;

    createSignedUrls(paths: string[], bucket: string, expiresIn: number): Promise<StorageSignedUrlResult[]>;
}
