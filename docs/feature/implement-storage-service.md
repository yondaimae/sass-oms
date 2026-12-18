# Feature: Storage Service (Supabase Storage)

## Context

Branch: `feature/confirm-slip`

ระบบต้องรองรับการอัปโหลดไฟล์ (โดยเฉพาะรูปใบสลิปการชำระเงิน) ไปยัง Supabase Storage
และเก็บ URL ไว้ใน field `slipUrl` ของ model `Slip` ใน Prisma schema

---

## โครงสร้างไฟล์

```
server/storage/
├── di/
│   └── storage.container.ts
├── domain/
│   ├── entities/
│   │   └── storage.entity.ts            # StorageEntity (path, publicUrl, bucket, mimeType, size)
│   ├── repositories/
│   │   └── storage.repository.ts        # IStorageRepository interface
│   └── errors/
│       └── storage.error.ts             # StorageUploadError, StorageDeleteError
├── applications/
│   ├── dto/
│   │   └── storage.dto.ts               # Zod schema + StorageUploadCommand, StorageDeleteCommand
│   ├── storage-upload/
│   │   ├── storageUpload.orchestrator.ts
│   │   └── storageUpload.usecase.ts
│   └── storage-delete/
│       ├── storageDelete.orchestrator.ts
│       └── storageDelete.usecase.ts
└── infrastructure/
    ├── supabase/
    │   └── storage.supabase.repository.ts  # Supabase Admin implementation
    └── actions/
        ├── storageUpload.action.ts
        └── storageDelete.action.ts
```

---

## Use Cases

| Use Case | Input | Output |
|---|---|---|
| `storage-upload` | `file: File`, `bucket: string`, `folder: string` | `{ path, publicUrl }` |
| `storage-delete` | `path: string`, `bucket: string` | `void` |

---

## Key Design Decisions

1. **`IStorageRepository`** — abstract interface ไม่ผูกติดกับ Supabase implementation
2. **`StorageSupabaseRepository`** — ใช้ `supabaseAdmin` (service role key) สำหรับ server-side upload/delete
3. **ไม่สร้าง Prisma model ใหม่** — เก็บแค่ URL ใน model ที่ใช้งาน (เช่น `Slip.slipUrl`)
4. **Bucket strategy** — รองรับ multiple buckets ผ่าน parameter (เช่น `slips`, `documents`)
5. **Path naming** — `{folder}/{timestamp}-{randomId}.{ext}` เพื่อป้องกัน collision
6. **ErrorDomain** — เพิ่ม `STORAGE: 'storage'` ใน `server/logger/errorDomain.ts`

---

## Error Codes

| Error Class | Code | Status |
|---|---|---|
| `StorageUploadError` | `error.storage.upload` | 500 |
| `StorageDeleteError` | `error.storage.delete` | 500 |

---

## Dependencies

- `supabaseAdmin` จาก `@/server/share/libs/supabase/admin`
- ไม่ต้องการ Prisma client (ไม่มี DB operation ใน storage domain)
