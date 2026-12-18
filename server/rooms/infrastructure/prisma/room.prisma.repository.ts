import {ITransactionClient, Prisma, PrismaClient, Room, RoomStatus} from "@/server/share/libs/prisma";
import {IRoomRepository} from "@/server/rooms/domain/repositories/room.repository";
import {RoomEntity} from "@/server/rooms/domain/entities/room.entity";
import {RequestListRoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {RoomBatchNameExistError, RoomNameExistError} from "@/server/rooms/domain/errors/rooms.error";

type PrismaClientLike = PrismaClient | ITransactionClient;

// ชน partial unique index "Room_workSpaceId_name_live_key" (ชื่อห้องซ้ำในหอเดียวกัน ไม่นับห้องที่ลบแล้ว) — ด่านสุดท้าย
// ของ 2 request พร้อมกันที่ check ชื่อซ้ำระดับแอป (findByName/findExistByNames) ไม่ครอบ (APP-20)
const isUniqueViolation = (error: unknown) =>
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

const rethrowNameExist = (error: unknown, mapped: () => Error): never => {
    throw isUniqueViolation(error) ? mapped() : error;
};

export class RoomPrismaRepository implements IRoomRepository {
    // ใช้สำหรับเชื่อมกับ Prisma Client
    constructor(private readonly client: PrismaClientLike) {
    }

    /**
     * บันทึกข้อมูล Tenant (Upsert หากมีอยู่แล้ว หรือสร้างใหม่หากยังไม่มี)
     */
    public async create(data: RoomEntity): Promise<RoomEntity | null> {
        const dataToSave = this.toPersistence(data);
        // ใช้ Prisma Upsert เพื่อบันทึกหรืออัปเดตข้อมูล
        const createProfile = await this.client.room.create({
            data: dataToSave,
        }).catch((error) => rethrowNameExist(error, () => new RoomNameExistError()));
        return this.toDomain(createProfile);
    }

    public async list(request: RequestListRoomCommand): Promise<{ data: RoomEntity[], total: number }> {
        const {filter, skip, take, search} = request;
        const searchAsStatus = Object.values(RoomStatus).includes(search as any)
            ? (search as RoomStatus)
            : undefined;
        const whereCondition: Prisma.RoomWhereInput = {
            ...filter,
            OR: search
                ? [
                    {status: {equals: searchAsStatus}},
                    {name: {contains: search}},
                ]
                : undefined,
            deletedAt: null,
        };
        const total = await this.client.room.count({
            where: whereCondition,
        })
        const data = await this.client.room.findMany({
            where: whereCondition,
            skip,
            take,
            orderBy: {createdAt: 'desc'},
        })
        const resEntity = data.map(this.toDomain);
        return {total, data: resEntity}
    }

    async update(room: RoomEntity): Promise<RoomEntity | null> {
        // ต้องเช็คว่าห้องที่จะแก้ไขเป็นของ workSpaceId นี้จริงก่อน — ป้องกันไม่ให้ผู้ใช้ tenant หนึ่งแก้ไข/ย้าย
        // ห้องของอีก tenant ได้ด้วยการเดา id (ถ้าไม่เช็คก่อน update จะยัง reassign workspace ของห้องคนอื่นสำเร็จ)
        const existing = await this.client.room.findFirst({
            where: {id: room.id, workSpaceId: room.workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }
        const prismaData = this.toUpdatePersistence(room);
        const updatedRoom = await this.client.room.update({
            where: {id: room.id},
            data: prismaData,
        }).catch((error) => rethrowNameExist(error, () => new RoomNameExistError()));
        return this.toDomain(updatedRoom);
    }

    async softDelete(id: string, workSpaceId: string): Promise<RoomEntity | null> {
        const existing = await this.client.room.findFirst({
            where: {id, workSpaceId, deletedAt: null},
        });
        if (!existing) {
            return null;
        }
        const deletedRoom = await this.client.room.update({
            where: {id},
            data: {deletedAt: new Date()},
        });
        return deletedRoom ? this.toDomain(deletedRoom) : null;
    }

    async findByName(name: string, workSpaceId: string): Promise<RoomEntity | null> {
        const room = await this.client.room.findFirst({
            where: {name, workSpaceId, deletedAt: null},
        });
        return room ? this.toDomain(room) : null;
    }

    async findExistByNames(names: string[], workSpaceId: string): Promise<string[]> {
        if (names.length === 0) return [];
        const rooms = await this.client.room.findMany({
            where: {name: {in: names}, workSpaceId, deletedAt: null},
            select: {name: true},
        });
        return rooms.map(r => r.name);
    }

    async findExistById(id: string, workSpaceId: string): Promise<boolean> {
        const room = await this.client.room.count({
            where: {id, workSpaceId, deletedAt: null},
        });
        return room > 0;
    }

    async findExistByIds(ids: string[], workSpaceId: string): Promise<string[]> {
        const rooms = await this.client.room.findMany({
            where: {id: {in: ids}, workSpaceId, deletedAt: null},
            select: {id: true},
        });
        return rooms.map(r => r.id);
    }

    async findLiveIdsByWorkSpaceId(workSpaceId: string): Promise<string[]> {
        const rooms = await this.client.room.findMany({
            where: {workSpaceId, deletedAt: null},
            select: {id: true},
        });
        return rooms.map(r => r.id);
    }

    async findLiveRents(query: { workSpaceId: string; ids?: string[] }): Promise<{ id: string; baseRent: number }[]> {
        const rooms = await this.client.room.findMany({
            where: {workSpaceId: query.workSpaceId, deletedAt: null, ...(query.ids ? {id: {in: query.ids}} : {})},
            select: {id: true, baseRent: true},
        });
        return rooms.map((room) => ({id: room.id, baseRent: room.baseRent.toNumber()}));
    }

    async findNamesByIds(query: { ids: string[]; workSpaceId: string }): Promise<{ id: string; name: string }[]> {
        return this.client.room.findMany({
            where: {id: {in: query.ids}, workSpaceId: query.workSpaceId},
            select: {id: true, name: true},
        });
    }

    async findOccupiedByIds(ids: string[], workSpaceId: string): Promise<{
        id?: string;
        name: string;
        baseRent: number;
        workSpaceId?: string;
        roomTypeId: number;
        status: "VACANT" | "OCCUPIED";
        createdAt?: Date;
        updatedAt?: Date;
        DeletedAt?: Date | null;
    }[]> {
        const whereCondition: Prisma.RoomWhereInput = {
            status: RoomStatus.OCCUPIED,
            workSpaceId,
            deletedAt: null,
        };
        if (ids.length > 0) {
            whereCondition.id = {in: ids};
        }
        const rooms = await this.client.room.findMany({
            where: whereCondition,
            orderBy: {name: 'asc'}
        });
        const resEntity = rooms.map(this.toDomain);
        return resEntity.map(r => r.toJSON())
    }

    async existsByWorkSpaceId(workSpaceId: string): Promise<boolean> {
        const count = await this.client.room.count({
            where: {workSpaceId, deletedAt: null},
        });
        return count > 0;
    }

    async countByTenantId(tenantId: string): Promise<number> {
        return this.client.room.count({where: {tenantId, deletedAt: null}});
    }

    async createMany(rooms: RoomEntity[]): Promise<RoomEntity[]> {
        // createManyAndReturn ยิง INSERT ... RETURNING ครั้งเดียว (รองรับบน Postgres) ได้ id/createdAt/updatedAt
        // ที่ DB generate กลับมาครบโดยไม่ต้อง create() ทีละแถว — เป็น SQL statement เดียวจึง all-or-nothing
        // อยู่แล้วในตัว ไม่ต้องห่อ $transaction เพิ่ม
        const data = rooms.map((room) => this.toCreateManyPersistence(room));
        const created = await this.client.room.createManyAndReturn({data})
            .catch((error) => rethrowNameExist(error, () => new RoomBatchNameExistError()));
        return created.map(this.toDomain);
    }

    /**
     * แปลงข้อมูลจาก Prisma Model (Persistence Layer) เป็น Room Entity (Domain Layer)
     */
    private toDomain(prismaData: Room): RoomEntity {
        return RoomEntity.create({...prismaData, baseRent: prismaData.baseRent.toNumber()});
    }

    /**
     * แปลงข้อมูลจาก Room Entity (Domain Layer) เป็น Prisma Model (Persistence Layer)
     */
    private toPersistence(entity: RoomEntity): Prisma.RoomUncheckedCreateInput {
        const data = entity.toJSON()
        // scalar workSpaceId/tenantId — ไม่มี relation ไป WorkSpaces แล้ว (ห้ามข้าม domain ระดับข้อมูล, CLAUDE.md § Data Ownership)
        return {
            id: data.id as string,
            name: data.name,
            roomTypeId: data.roomTypeId ?? 0,
            baseRent: data.baseRent,
            status: data.status as RoomStatus,
            workSpaceId: data.workSpaceId as string,
            tenantId: data.tenantId as string,
        };
    }

    /**
     * แปลงข้อมูลสำหรับ update — ไม่แตะ tenantId (ห้องไม่ย้าย tenant) และไม่ใช้ relation
     */
    private toUpdatePersistence(entity: RoomEntity): Prisma.RoomUncheckedUpdateInput {
        const data = entity.toJSON()
        return {
            name: data.name,
            roomTypeId: data.roomTypeId ?? 0,
            baseRent: data.baseRent,
            status: data.status as RoomStatus,
            workSpaceId: data.workSpaceId as string,
        };
    }

    /**
     * แปลงข้อมูลจาก Room Entity เป็น input ของ createMany/createManyAndReturn โดยเฉพาะ — ต่างจาก
     * toPersistence() ตรงที่ createMany ไม่รองรับ nested relation `connect` ต้องส่ง workSpaceId เป็น
     * scalar field ตรงๆ เท่านั้น
     */
    private toCreateManyPersistence(entity: RoomEntity): Prisma.RoomCreateManyInput {
        const data = entity.toJSON()
        return {
            id: data.id as string,
            name: data.name,
            roomTypeId: data.roomTypeId ?? 0,
            baseRent: data.baseRent,
            status: data.status as RoomStatus,
            workSpaceId: data.workSpaceId as string,
            tenantId: data.tenantId as string,
        };
    }
}
