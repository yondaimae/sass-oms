// พิมพ์ "yes" ถ้า DB ที่ .env ชี้ถูก seed แล้ว (มี Plan อย่างน้อย 1 แถว) — prisma/seed.ts รันได้กับ DB ว่างเท่านั้น (createMany)
// ใช้โดย scripts/local-docker.sh seed เพื่อข้ามการ seed ซ้ำ
import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";

prisma.plan.count()
    .then((count) => console.log(count > 0 ? "yes" : "no"))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
