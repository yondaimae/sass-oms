// Class นี้อยู่ใน Infrastructure Layer และจัดการ Prisma โดยตรง


import {Prisma, PrismaClient} from "@/generated/prisma/client";
import {IUnitOfWork} from "@/server/share/domain/unitOfWork/unit-of-work.interface";
import {ITransactionClient} from "@/server/share/libs/prisma";

export class PrismaUnitOfWork implements IUnitOfWork {
    constructor(private readonly prisma: PrismaClient) {
    }

    public async runInTransaction<T>(fn: (tx: ITransactionClient) => Promise<T>): Promise<T> {
        // ใช้ Prisma Transaction ในการรันฟังก์ชัน
        // แก้ไข: ระบุประเภทของ 'tx' อย่างชัดเจนเพื่อแก้ไขข้อผิดพลาด TS7006
        // timeout: default 5000ms ไม่พอสำหรับ orchestrator ที่ทำหลาย round-trip ต่อเนื่อง (เช่น
        // InvoiceItemReviseOrchestrator ที่ loop update/create ทีละ item ต่อ tx เดียว) โดยเฉพาะ
        // เมื่อ DB เป็น Supabase Cloud ที่มี network latency — เพิ่มเป็น 15000ms กัน timeout error
        return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            return fn(tx);
        }, {timeout: 15000});
    }
}
