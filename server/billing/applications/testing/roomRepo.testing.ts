import {vi} from 'vitest';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';

// phase 5b — mock ของ RoomPublicService ในมุมของ billing: ห้องที่ขอมาทุกห้องถือว่า live (ปรับต่อ test ได้ด้วย mockResolvedValueOnce)
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
export const makeBillingRoomRepo = (baseRent = 5000): IRoomRepository => ({
    existsByWorkSpaceId: vi.fn(),
    findOccupiedByIds: vi.fn(),
    findExistByIds: vi.fn(async (ids: string[]) => ids),
    findLiveIdsByWorkSpaceId: vi.fn(async () => []),
    findLiveRentsByWorkSpaceId: vi.fn(async (_workSpaceId: string, ids?: string[]) => (ids ?? []).map((id) => ({id, baseRent}))),
    findNamesByIds: vi.fn(async (ids: string[]) => ids.map((id) => ({id, name: id}))),
});
