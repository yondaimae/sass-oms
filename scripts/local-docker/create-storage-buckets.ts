// สร้าง bucket ทั้ง 4 ตัวใน Supabase Storage แบบ private (ถ้ายังไม่มี) — idempotent ใช้ได้ทั้ง dev และ production
// รัน: scripts/local-docker.sh buckets (หรือ pnpm exec tsx scripts/local-docker/create-storage-buckets.ts — ใช้ Supabase ที่ .env ชี้)
import "dotenv/config";
import {createClient} from "@supabase/supabase-js";
import {ALLOWED_STORAGE_BUCKETS} from "@/server/share/constants/storageBuckets";

async function main() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceRoleKey) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
    const supabase = createClient(url, serviceRoleKey, {auth: {persistSession: false, autoRefreshToken: false}});

    const {data: existing, error} = await supabase.storage.listBuckets();
    if (error) throw error;
    const names = new Set(existing.map((bucket) => bucket.name));

    for (const bucket of ALLOWED_STORAGE_BUCKETS) {
        if (names.has(bucket)) {
            const current = existing.find((b) => b.name === bucket);
            console.log(`bucket ${bucket}: exists${current?.public ? " — ⚠️ PUBLIC, make it private in the dashboard" : " (private)"}`);
            continue;
        }
        const {error: createError} = await supabase.storage.createBucket(bucket, {public: false});
        if (createError) throw createError;
        console.log(`bucket ${bucket}: created (private)`);
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
