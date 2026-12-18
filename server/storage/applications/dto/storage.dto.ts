import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {ALLOWED_STORAGE_BUCKETS} from "@/server/share/constants/storageBuckets";

// bucket ที่ระบบยอมรับจริง (ALLOWED_STORAGE_BUCKETS) — client ห้ามส่งชื่อ bucket อื่นนอกลิสต์นี้เข้ามา

const storageBucketField = z.string()
    .min(1, MessageKeyMap.validate.required)
    .refine((v) => (ALLOWED_STORAGE_BUCKETS as readonly string[]).includes(v), MessageKeyMap.validate.invalidFormat);

export const storageUploadSchema = z.object({
    file: z.any().refine((v) => v instanceof File, MessageKeyMap.validate.required),
    bucket: storageBucketField,
    // ต้องอยู่ใน ALLOWED_STORAGE_FOLDERS ของ bucket — ตรวจที่ StorageUploadOrchestrator (ไม่มี default)
    folder: z.string().min(1, MessageKeyMap.validate.required),
    // ฝั่ง server (action) เป็นคน derive แล้วเติมค่าให้เสมอจาก session — ไม่ใช่ค่าที่ client ส่งมาตรงๆ
    workSpaceId: z.string().optional(),
    actorId: z.string().optional(),
});

export type StorageUploadCommand = z.infer<typeof storageUploadSchema>;

export const storageDeleteSchema = z.object({
    path: z.string().min(1, MessageKeyMap.validate.required),
    bucket: storageBucketField,
    workSpaceId: z.string().optional(),
    actorId: z.string().optional(),
});

export type StorageDeleteCommand = z.infer<typeof storageDeleteSchema>;
