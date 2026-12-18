// สร้างบัญชี platform admin ในขั้นเดียว: Supabase auth user (ยืนยันอีเมลแล้ว) + Profile (ชื่อเข้ารหัส) + PlatformAdmin — idempotent
// (มีอยู่แล้วก็ข้าม/คืนสถานะ) ใช้กับ Supabase ที่ .env ชี้ — production ใช้ทางปกติ (สมัครผ่านหน้าเว็บ แล้ว prisma/seed-platform-admin.ts)
// รัน: scripts/local-docker.sh admin <email> <password>
import "dotenv/config";
import {createClient} from "@supabase/supabase-js";
import {prisma} from "@/server/share/libs/prisma";
import {encryptPII} from "@/server/share/libs/crypto/piiCipher";

async function main() {
    const email = process.argv[2]?.trim().toLowerCase();
    const password = process.argv[3];
    if (!email || !password) throw new Error("usage: scripts/local-docker.sh admin <email> <password>");

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: {persistSession: false, autoRefreshToken: false},
    });

    let profile = await prisma.profile.findUnique({where: {email}, select: {id: true}});
    if (!profile) {
        const {data, error} = await supabase.auth.admin.createUser({email, password, email_confirm: true});
        if (error || !data.user) throw error ?? new Error("createUser returned no user");
        profile = await prisma.profile.create({
            data: {id: data.user.id, email, firstName: encryptPII("Platform"), lastName: encryptPII("Admin")},
            select: {id: true},
        });
        console.log(`auth user + profile: created ${email}`);
    } else {
        console.log(`profile: exists ${email} (password unchanged)`);
    }

    await prisma.platformAdmin.upsert({
        where: {profileId: profile.id},
        create: {profileId: profile.id},
        update: {deletedAt: null},
    });
    console.log(`platformAdmin: ${email} — sign in at /signin, you land on /admin`);
}

main()
    .catch((error) => {
        console.error(error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
