// Interface นี้อยู่ใน Domain Layer และเป็นอิสระจาก Prisma


import {IUnitOfWork} from "@/server/share/domain/unitOfWork/unit-of-work.interface";

export interface IUnitOfWorkFactory {
    // เมธอดสำหรับสร้าง Unit of Work
    create(): IUnitOfWork;
}
