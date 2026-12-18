import "dotenv/config";
import {Prisma, PrismaClient} from "@/generated/prisma/client";
import {Pool} from 'pg';
import {PrismaPg} from '@prisma/adapter-pg';
import {traceStore} from "@/server/share/libs/traceContext";

// สร้าง Pool สำหรับเชื่อมต่อ Postgres
const pool = new Pool({connectionString: process.env.DATABASE_URL});
// "ดัก" การทำงานของ pool.query
const originalQuery = pool.query.bind(pool);
pool.query = ((queryText: any, values: any, callback: any) => {
    const traceId = traceStore.getStore()?.traceId;

    // ถ้ามี traceId ให้แทรก Comment ลงใน queryText
    if (traceId && typeof queryText === 'string') {
        queryText = `/* traceId: ${traceId} */ ${queryText}`;
    }

    return originalQuery(queryText, values, callback);
}) as any;
// สร้าง Adapter
const adapter = new PrismaPg(pool);

// ส่ง adapter เข้าไปใน constructor
const prisma = new PrismaClient({
    adapter,
    log: ['query', 'info', 'warn', 'error'],
});

export type ITransactionClient = Prisma.TransactionClient;
export * from "@/generated/prisma/client";
export {prisma, Prisma, PrismaClient};


