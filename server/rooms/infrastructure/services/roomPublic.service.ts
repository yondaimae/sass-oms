import {IRoomRepository as IBillingRoomContract} from "@/server/billing/domain/contracts/room.repository";
import {IRoomRepository as IMeterRoomContract} from "@/server/meter/domain/contracts/rooms.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {RoomFindLiveRentsUseCase} from "@/server/rooms/applications/room-find-live-rents/roomFindLiveRents.usecase";
import {RoomFindNamesUseCase} from "@/server/rooms/applications/room-find-names/roomFindNames.usecase";
import {RoomFindLiveIdsUseCase} from "@/server/rooms/applications/room-find-live-ids/roomFindLiveIds.usecase";
import {RoomFindOccupiedUseCase} from "@/server/rooms/applications/room-find-occupied/roomFindOccupied.usecase";
import {RoomFindExistUseCase} from "@/server/rooms/applications/room-find-exist/roomFindExist.usecase";
import {RoomExistAnyUseCase} from "@/server/rooms/applications/room-exist-any/roomExistAny.usecase";
import {RoomCountByTenantUseCase} from "@/server/rooms/applications/room-count-by-tenant/roomCountByTenant.usecase";
import {ITenantRoomUsageRepository} from "@/server/tenant/domain/contracts/tenantUsage.repository";

export class RoomPublicService implements IBillingRoomContract, IMeterRoomContract, ITenantRoomUsageRepository {
    constructor(
        private readonly roomFindOccupiedUseCase: RoomFindOccupiedUseCase,
        private readonly roomFindExistUseCase: RoomFindExistUseCase,
        private readonly roomExistAnyUseCase: RoomExistAnyUseCase,
        private readonly roomFindLiveIdsUseCase: RoomFindLiveIdsUseCase,
        private readonly roomFindLiveRentsUseCase: RoomFindLiveRentsUseCase,
        private readonly roomFindNamesUseCase: RoomFindNamesUseCase,
        private readonly roomCountByTenantUseCase: RoomCountByTenantUseCase,
    ) {
    }

    findOccupiedByIds(ids: string[], workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.roomFindOccupiedUseCase.handle({ids, workSpaceId}, traceId, audit);
    }

    findExistByIds(ids: string[], workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.roomFindExistUseCase.handle({ids, workSpaceId}, traceId, audit);
    }

    existsByWorkSpaceId(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.roomExistAnyUseCase.handle(workSpaceId, traceId, audit);
    }

    findLiveIdsByWorkSpaceId(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.roomFindLiveIdsUseCase.handle(workSpaceId, traceId, audit);
    }

    findLiveRentsByWorkSpaceId(workSpaceId: string, ids?: string[]) {
        const {traceId, audit} = getAuditContext();
        return this.roomFindLiveRentsUseCase.handle({workSpaceId, ids}, traceId, audit);
    }

    findNamesByIds(ids: string[], workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.roomFindNamesUseCase.handle({ids, workSpaceId}, traceId, audit);
    }

    // tenant — นับห้องทั้ง tenant ก่อนเปลี่ยนแผน (BR-37)
    countByTenantId(tenantId: string) {
        const {traceId, audit} = getAuditContext();
        return this.roomCountByTenantUseCase.handle(tenantId, traceId, audit);
    }
}
