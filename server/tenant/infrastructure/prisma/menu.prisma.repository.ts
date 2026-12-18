import {ITransactionClient, Menu, PrismaClient} from "@/server/share/libs/prisma";
import {IMenuRepository} from "@/server/tenant/domain/repositories/menu.repository";
import {MenuEntity} from "@/server/tenant/domain/entities/menu.entity";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class MenuPrismaRepository implements IMenuRepository {
    // ใช้สำหรับเชื่อมกับ Prisma Client
    constructor(private readonly client: PrismaClientLike) {
    }

    public async list(): Promise<MenuEntity[]> {
        const menus = await this.client.menu.findMany({
            where: {deletedAt: null},
            orderBy: {number: 'asc'},
        });
        return menus.map(this.toDomain);
    }

    /**
     * แปลงข้อมูลจาก Prisma Model (Persistence Layer) เป็น Menu Entity (Domain Layer)
     */
    private toDomain(prismaData: Menu): MenuEntity {
        return MenuEntity.create({
            id: prismaData.id,
            title: prismaData.title,
            url: prismaData.url,
            parentId: prismaData.parentId,
            number: prismaData.number,
            icon: prismaData.icon,
            newTab: prismaData.newTab,
            featureKey: prismaData.featureKey,
            createdAt: prismaData.createdAt,
            updatedAt: prismaData.updatedAt,
            deletedAt: prismaData.deletedAt,
        });
    }

    // toPersistence() ยังไม่ต้องมี — IMenuRepository มีแค่ list() (read-only) ตอนนี้ ยังไม่มี use-case
    // create/update Menu เลย เพิ่มตอนมี write path จริงเท่านั้น (กันไม่ให้เป็น dead code)
}
