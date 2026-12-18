import {
    IResponseBillingCyclePeriod,
    IResponseInvoiceDetail,
    IResponseInvoiceSlip,
    RequestListBillingCycleCommand
} from "@/server/billing/applications/dto/billingCycle.dto";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {IMeterReadingRepository} from "@/server/billing/domain/contracts/meterReading.repository";
import {ISlipRepository} from "@/server/billing/domain/repositories/slip.repository";
import {ISlipStorageRepository} from "@/server/billing/domain/contracts/slipStorage.repository";
import {isOwnedSlipPath} from "@/server/billing/domain/services/slipPath.service";
import {SLIP_BUCKET} from "@/server/share/constants/storageBuckets";
import {InvoiceProps} from "@/server/billing/domain/entities/invoice.entity";

const SLIP_SIGNED_URL_EXPIRES_IN = 3600;

interface RoomRow {
    id?: string;
    name: string;
    baseRent: number;
    status?: 'VACANT' | 'OCCUPIED';
    roomState?: 'VACANT' | 'DELETED';
}

export class BillingCycleOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly roomRepository: IRoomRepository,
        private readonly meterReadingRepository: IMeterReadingRepository,
        private readonly slipRepository: ISlipRepository,
        private readonly storageRepository: ISlipStorageRepository,
    ) {
    }

    async execute(request: RequestListBillingCycleCommand): Promise<IResponseBillingCyclePeriod> {
        const workSpaceId = request.filter?.workSpaceId as string;
        const cycleMonth = request.filter?.cycleMonth as number;
        const cycleYear = request.filter?.cycleYear as number;

        // fetch cycle + rooms in parallel — they are independent queries
        const [list, occupiedRooms] = await Promise.all([
            this.billingCycleRepository.findByMonth(workSpaceId, cycleMonth, cycleYear),
            this.roomRepository.findOccupiedByIds([], workSpaceId),
        ]);

        const invoiceMap = new Map<string, InvoiceProps>(
            (list?.invoices ?? []).map(inv => [inv.roomId, inv]),
        );

        // รอบที่มีอยู่แล้ว: ทุกห้องที่มีบิลในรอบต้องขึ้น แม้ตอนนี้ห้องว่าง (ผู้เช่าย้ายออก) หรือถูกลบ — ไม่งั้นยอดรายงานเดือนเก่าขาด
        // และบิลค้างของผู้เช่าที่ย้ายออกรับชำระไม่ได้ (AL-33, docs/fix/billing/past-month-rooms-with-bills.md)
        const allRooms: RoomRow[] = [...occupiedRooms, ...await this.findBilledRoomsNotOccupied(invoiceMap, occupiedRooms, workSpaceId)];
        const allRoomIds = allRooms.map(r => r.id ?? '').filter(Boolean);

        // ต้อง fetch เสมอ ไม่ขึ้นกับว่ามี BillingCycle ของเดือนนี้แล้วหรือยัง — ผู้ใช้บันทึกเลขมิเตอร์ได้ก่อน
        // generate บิลเสมอ (สถานะปกติของทุกเดือนก่อนกด generate) ถ้า fetch แค่ตอนมี BillingCycle แล้ว
        // ห้องที่เพิ่งบันทึกมิเตอร์แต่ยังไม่ generate จะเห็น meter: [] เสมอ (ดู
        // docs/fix/billing/meter-usage-missing-before-cycle-generated.md)
        const meterReadings = await this.meterReadingRepository.findByCycle(workSpaceId, allRoomIds, cycleMonth, cycleYear);
        const meterByRoom = meterReadings.reduce<Map<string, typeof meterReadings>>((acc, m) => {
            if (!acc.has(m.roomId)) acc.set(m.roomId, []);
            acc.get(m.roomId)!.push(m);
            return acc;
        }, new Map());

        const invoiceIds = Array.from(invoiceMap.values())
            .map(inv => inv.id)
            .filter((id): id is string => !!id);
        const slipByInvoiceId = await this.fetchSlipByInvoiceId(invoiceIds, workSpaceId);

        const invoiceRows = allRooms.map((room): IResponseInvoiceDetail => {
            const roomId = room.id ?? '';
            const invoice = invoiceMap.get(roomId);
            const meters = meterByRoom.get(roomId) ?? [];
            const meterDetail = meters.map(m => ({
                id: m.id,
                type: m.type,
                previousMeter: m.prevReading,
                currentMeter: m.currReading,
                unitPrice: m.unitPrice,
                totalAmount: m.totalAmount ?? 0,
            }));
            if (invoice) {
                return {
                    id: invoice.id,
                    roomId,
                    roomName: room.name,
                    baseRent: room.baseRent,
                    grandTotal: invoice.grandTotal,
                    ...(room.roomState ? {roomState: room.roomState} : {}),
                    status: invoice.status,
                    createdAt: invoice.createdAt,
                    meter: meterDetail,
                    invoiceItems: invoice.items ?? [],
                    slip: slipByInvoiceId.get(invoice.id!) ?? null,
                };
            }
            return {
                id: undefined,
                roomId,
                roomName: room.name,
                baseRent: room.baseRent,
                grandTotal: 0,
                roomStatus: room.status,
                status: undefined,
                meter: meterDetail,
                invoiceItems: [],
                slip: undefined,
            };
        });

        if (list) {
            return {
                id: list.id,
                status: list.status,
                totalAmount: list.totalAmount ?? 0,
                startDate: list.startDate,
                endDate: list.endDate,
                dueDate: list.dueDate,
                cycleMonth: list.cycleMonth,
                cycleYear: list.cycleYear,
                invoice: invoiceRows,
            };
        }

        // billing cycle does not exist — return all occupied rooms as empty rows (still with meter readings)
        return {
            id: undefined,
            status: undefined,
            totalAmount: 0,
            startDate: undefined,
            endDate: undefined,
            dueDate: undefined,
            cycleMonth: undefined,
            cycleYear: undefined,
            invoice: invoiceRows,
        };
    }

    // ห้องที่มีบิลในรอบแต่ไม่อยู่ในรายการห้องที่มีผู้เช่าตอนนี้ — ชื่อจาก findNamesByIds (รวมห้องที่ลบแล้ว), ห้องที่ยังอยู่ = ย้ายออก (VACANT)
    // ได้ค่าเช่าจาก findLiveRentsByWorkSpaceId, ไม่อยู่ = ลบห้องแล้ว (DELETED); เรียงตามชื่อ ต่อท้ายห้องที่มีผู้เช่า — ไม่มีห้องแบบนี้ = ไม่ query เพิ่ม
    private async findBilledRoomsNotOccupied(
        invoiceMap: Map<string, InvoiceProps>,
        occupiedRooms: RoomRow[],
        workSpaceId: string,
    ): Promise<RoomRow[]> {
        const occupiedIds = new Set(occupiedRooms.map(r => r.id));
        const missingIds = Array.from(invoiceMap.keys()).filter(id => !occupiedIds.has(id));
        if (missingIds.length === 0) return [];

        const [names, liveRents] = await Promise.all([
            this.roomRepository.findNamesByIds(missingIds, workSpaceId),
            this.roomRepository.findLiveRentsByWorkSpaceId(workSpaceId, missingIds),
        ]);
        const nameById = new Map(names.map(r => [r.id, r.name]));
        const rentById = new Map(liveRents.map(r => [r.id, r.baseRent]));
        return missingIds
            .map((id): RoomRow => ({
                id,
                name: nameById.get(id) ?? '-',
                baseRent: rentById.get(id) ?? 0,
                roomState: rentById.has(id) ? 'VACANT' : 'DELETED',
            }))
            .sort((a, b) => a.name.localeCompare(b.name, 'th', {numeric: true}));
    }

    // ดึงสลิปล่าสุดต่อ invoiceId แบบ batched (1 query + 1 signed-url call ไม่ว่าจะมีกี่ invoice) แล้ว
    // correlate signed URL กลับด้วย path (ไม่ใช่ index) เพราะ Supabase ไม่รับประกัน order ของผลลัพธ์ —
    // path ไหน sign ไม่สำเร็จ ตัด invoice นั้นออกจาก map เฉย ๆ (กลายเป็น slip: null ที่ caller) ไม่ throw
    private async fetchSlipByInvoiceId(invoiceIds: string[], workSpaceId: string): Promise<Map<string, IResponseInvoiceSlip>> {
        if (invoiceIds.length === 0) return new Map();

        // ตัดสลิปที่ path ไม่อยู่ใน namespace ของ workspace นี้ทิ้งก่อน sign (กลายเป็น slip: null ที่ caller) ดู
        // docs/fix/storage/storage-path-ownership.md Rule E
        const slips = (await this.slipRepository.findLatestByInvoiceIds(invoiceIds, workSpaceId))
            .filter(s => isOwnedSlipPath(s.slipUrl, workSpaceId));
        if (slips.length === 0) return new Map();

        const signedResults = await this.storageRepository.createSignedUrls(
            slips.map(s => s.slipUrl),
            SLIP_BUCKET,
            SLIP_SIGNED_URL_EXPIRES_IN,
        );
        const signedUrlByPath = new Map(signedResults.map(r => [r.path, r.signedUrl]));

        const entries: [string, IResponseInvoiceSlip][] = [];
        for (const slip of slips) {
            const signedUrl = signedUrlByPath.get(slip.slipUrl);
            if (!signedUrl) continue;
            entries.push([slip.invoiceId, {
                id: slip.id!,
                slipUrl: signedUrl,
                amount: slip.amount,
                paymentDate: slip.paymentDate,
                note: slip.note ?? undefined,
            }]);
        }
        return new Map(entries);
    }
}
