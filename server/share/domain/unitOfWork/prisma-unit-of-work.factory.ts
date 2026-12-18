import {PrismaClient} from "@/generated/prisma/client";
import {IUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/unit-of-work.factory.interface";
import {IUnitOfWork} from "@/server/share/domain/unitOfWork/unit-of-work.interface";
import {PrismaUnitOfWork} from "@/server/share/domain/unitOfWork/prisma-unit-of-work";

export class PrismaUnitOfWorkFactory implements IUnitOfWorkFactory {
    constructor(private readonly prisma: PrismaClient) {
    }

    create(): IUnitOfWork {
        return new PrismaUnitOfWork(this.prisma);
    }
}
