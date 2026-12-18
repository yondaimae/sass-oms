import {prisma} from "@/server/share/libs/prisma";
import {encryptPII, isEncryptedPII} from "@/server/share/libs/crypto/piiCipher";

/**
 * Backfill: เข้ารหัส firstName/lastName/phone ของแถวเดิมที่ยังเป็น plaintext
 * Idempotent — เช็ค isEncryptedPII() ก่อนทุก field จึงรันซ้ำได้ปลอดภัย ไม่เข้ารหัสซ้อน
 * รัน: pnpm dlx tsx scripts/backfill-encrypt-profile-pii.ts (ผู้ใช้รันเอง — ดู CLAUDE.md/memory เรื่อง DB step)
 */
async function main() {
    const profiles = await prisma.profile.findMany({
        select: {id: true, firstName: true, lastName: true, phone: true},
    });

    let updatedCount = 0;
    for (const profile of profiles) {
        const data: { firstName?: string; lastName?: string; phone?: string } = {};
        if (!isEncryptedPII(profile.firstName)) data.firstName = encryptPII(profile.firstName);
        if (!isEncryptedPII(profile.lastName)) data.lastName = encryptPII(profile.lastName);
        if (profile.phone && !isEncryptedPII(profile.phone)) data.phone = encryptPII(profile.phone);

        if (Object.keys(data).length > 0) {
            await prisma.profile.update({where: {id: profile.id}, data});
            updatedCount += 1;
        }
    }

    console.log(`Backfill complete: ${updatedCount}/${profiles.length} profile(s) encrypted (rest already migrated or up to date).`);
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
