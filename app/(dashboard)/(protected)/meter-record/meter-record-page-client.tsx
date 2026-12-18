'use client'

import {useEffect, useMemo, useState, useTransition} from "react";
import {useRouter} from "next/navigation";
import {useForm} from "react-hook-form";
import {Form} from "@/components/ui/form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";
import {useRequirePermission} from "@/hooks/useRequirePermission";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {MeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";
import {meterRecordCreateAction} from "@/server/meter/infrastructure/actions/meterRecordCreate.action";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";
import {isCycleOpen} from "@/server/share/libs/billingMonth";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {useFormAction} from "@/hooks/useFormAction";
import {MeterRecordSkeleton} from "./components/MeterRecordSkeleton";
import {MeterRecordAlerts} from "./components/MeterRecordAlerts";
import {MeterProgressCard} from "./components/MeterProgressCard";
import {MeterFilterCard} from "./components/MeterFilterCard";
import {MeterMobileList} from "./components/MeterMobileList";
import {MeterRecordTable} from "./components/MeterRecordTable";
import {PrevReadingHint} from "./components/PrevReadingHint";
import {SaveActionBar} from "./components/SaveActionBar";
import {
    buildMeterRecordCommands,
    getCurrentRecord,
    getCycleKey,
    getLatestPreviousRecord,
    meterConfigSchema,
    MeterConfigValues,
    MeterFieldName,
    MeterTypeFilter,
    normalizeDecimalInput,
    RoomMeterData,
} from "./components/meterRecord.types";

// ข้อมูลทั้งหมดมาจาก page.tsx (Server Component) — ไม่ fetch เองตอน mount ดู docs/fix/meter/meter-record-ssr-first.md
export interface MeterRecordPageClientProps {
    cycleMonth: number;
    cycleYear: number;
    meterRecords: MeterRecordCommand[];
    rooms: RoomCommand[];
    cutOffDay: number;
    billingCycle: IResponseBillingCycle | null;
}

export function MeterRecordPageClient({
                                          cycleMonth,
                                          cycleYear,
                                          meterRecords,
                                          rooms,
                                          cutOffDay,
                                          billingCycle,
                                      }: MeterRecordPageClientProps) {
    useRequirePermission('view_meter');
    const {hasPermission} = useDashboardProfile();
    const canAdd = hasPermission('add_meter');
    const router = useRouter();
    const [isNavigating, startNavigation] = useTransition();

    const [roomMeters, setRoomMeters] = useState<RoomMeterData[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [roomFilter] = useState("all");
    const [statusFilter, setStatusFilter] = useState("OCCUPIED");

    const form = useForm<MeterConfigValues>({
        resolver: zodResolver(meterConfigSchema),
        defaultValues: {
            cycleMonth,
            cycleYear,
            typeFilter: "all",
            waterUnitPrice: "0",
            electricUnitPrice: "0",
        },
    });
    const {control, watch, setValue, getValues} = form;

    const typeFilter = watch("typeFilter") as MeterTypeFilter;

    // เดือนที่เลือกเปิดตั้งแต่วันตัดรอบของเดือนนั้น — กติกาเดียวกับ server ดู docs/fix/billing/record-and-bill-after-cutoff.md
    const isRecordAllowed = isCycleOpen(cutOffDay, cycleMonth, cycleYear, new Date());

    // เดือนที่เลือกอยู่ใน URL — server โหลดรอบบิลของเดือนนั้นใหม่ (Rule B)
    const handleCycleChange = (month: number, year: number) => {
        startNavigation(() => router.push(`/meter-record?month=${month}&year=${year}`));
    };

    // ห้องที่มีบิล live ในรอบนี้แก้มิเตอร์ที่นี่ไม่ได้ (บิลที่เผยแพร่แล้วแก้ผ่าน Edit Invoice; บิลร่างลบก่อนแล้วจดใหม่) — ห้องที่บิลร่างถูกลบ (หรือรอบถูกลบ)
    // จดใหม่ได้ (findByMonth กรองบิลที่ลบแล้ว) ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule G
    const lockedRoomIds = useMemo(
        () => new Set((billingCycle?.invoices ?? []).map((invoice) => invoice.roomId)),
        [billingCycle],
    );

    // ทั้งหน้าล็อกเมื่อทุกห้องมีบิลแล้ว (แสดงแถบเตือน + ซ่อนปุ่มบันทึก)
    const isBillingLocked = rooms.length > 0 && rooms.every((room) => lockedRoomIds.has(room.id as string));

    // บอกทางแก้เลขของห้องที่ล็อก — บิลร่าง: ลบบิลร่าง → แก้ → สร้างบิลใหม่; บิลที่เผยแพร่แล้ว: แก้ไขบิล (docs/fix/meter/meter-reading-correction.md)
    const lockedRoomNames = useMemo(() => {
        const nameOf = new Map(rooms.map((room) => [room.id as string, room.name]));
        const invoices = billingCycle?.invoices ?? [];
        const names = (draft: boolean) => invoices
            .filter((invoice) => (invoice.status === 'DRAFT') === draft && nameOf.has(invoice.roomId))
            .map((invoice) => nameOf.get(invoice.roomId) as string);
        return {draft: names(true), published: names(false)};
    }, [billingCycle, rooms]);

    // Derive editable rows for the selected cycle from rooms + meter records
    // ห่วงโซ่เป็นของ server: มีเลขของเดือนก่อน → เลขครั้งก่อน = เลขเดือนนี้ของเดือนนั้น (ล็อก); ไม่มี = เลขแรกของห้อง แก้ได้จนกว่าห้องจะออกบิล
    // (นับต่อห้อง/ประเภท ไม่ใช่ทั้งหอ) ดู docs/fix/meter/meter-reading-correction.md
    useEffect(() => {
        const rows = rooms.map((room) => {
            const waterCurrent = getCurrentRecord(meterRecords, room.id as string, "WATER", cycleMonth, cycleYear);
            const electricCurrent = getCurrentRecord(meterRecords, room.id as string, "ELECTRIC", cycleMonth, cycleYear);
            const waterPrevious = getLatestPreviousRecord(meterRecords, room.id as string, "WATER", cycleMonth, cycleYear);
            const electricPrevious = getLatestPreviousRecord(meterRecords, room.id as string, "ELECTRIC", cycleMonth, cycleYear);
            const prevWater = waterPrevious?.currReading ?? waterCurrent?.prevReading ?? 0;
            const prevElectric = electricPrevious?.currReading ?? electricCurrent?.prevReading ?? 0;
            const isPrevWaterEditable = !waterPrevious;
            const isPrevElectricEditable = !electricPrevious;
            return {
                id: room.id as string,
                roomNumber: room.name,
                prevWater,
                prevElectric,
                prevWaterInput: String(prevWater),
                prevElectricInput: String(prevElectric),
                isPrevWaterEditable,
                isPrevElectricEditable,
                currentWater: waterCurrent ? String(waterCurrent.currReading) : "",
                currentElectric: electricCurrent ? String(electricCurrent.currReading) : "",
                waterRecordId: waterCurrent?.id,
                electricRecordId: electricCurrent?.id,
            };
        });
        setRoomMeters(rows);
    }, [cycleMonth, cycleYear, meterRecords, rooms]);

    // Default unit price fields to the latest recorded price
    useEffect(() => {
        const latestWater = meterRecords
            .filter((record) => record.type === "WATER")
            .sort((a, b) => getCycleKey(b.cycleMonth, b.cycleYear) - getCycleKey(a.cycleMonth, a.cycleYear))[0];
        const latestElectric = meterRecords
            .filter((record) => record.type === "ELECTRIC")
            .sort((a, b) => getCycleKey(b.cycleMonth, b.cycleYear) - getCycleKey(a.cycleMonth, a.cycleYear))[0];
        if (latestWater && getValues("waterUnitPrice") === "0") setValue("waterUnitPrice", String(latestWater.unitPrice));
        if (latestElectric && getValues("electricUnitPrice") === "0") setValue("electricUnitPrice", String(latestElectric.unitPrice));
    }, [meterRecords, getValues, setValue]);

    function isInputDisabled(roomId: string): boolean {
        return lockedRoomIds.has(roomId);
    }

    const filteredRooms = useMemo(() => {
        const keyword = searchQuery.trim().toLowerCase();
        return roomMeters.filter((room) => {
            const matchesSearch = keyword.length === 0 || room.roomNumber.toLowerCase().includes(keyword);
            const matchesRoom = roomFilter === "all" || room.id === roomFilter;
            const roomData = rooms.find((r) => r.id === room.id);
            const matchesStatus = statusFilter === "all" || roomData?.status === statusFilter;
            return matchesSearch && matchesRoom && matchesStatus;
        });
    }, [roomFilter, statusFilter, roomMeters, searchQuery, rooms]);

    const handleFieldChange = (roomId: string, field: MeterFieldName, value: string) => {
        if (!normalizeDecimalInput(value)) return;
        setRoomMeters((prev) =>
            prev.map((room) =>
                room.id === roomId ? {...room, [field]: value} : room,
            ),
        );
    };

    const showWater = typeFilter === "all" || typeFilter === "WATER";
    const showElectric = typeFilter === "all" || typeFilter === "ELECTRIC";
    const filledCount = filteredRooms.filter((room) => {
        return (!showWater || room.currentWater !== "") && (!showElectric || room.currentElectric !== "");
    }).length;
    const totalRooms = filteredRooms.length;
    const progressPercent = totalRooms === 0 ? 0 : Math.round((filledCount / totalRooms) * 100);

    const {isLoading: isSaving, onSubmit: handleSave} = useFormAction<MeterConfigValues>(
        async (config) => {
            if (isBillingLocked) {
                return {
                    success: false,
                    code: "CLIENT_ERROR",
                    statusCode: 400,
                    message: "มีการออกบิลสำหรับรอบนี้แล้ว ไม่สามารถบันทึกข้อมูลมิเตอร์ได้ที่นี่ กรุณาแก้ไขผ่านหน้าบิล",
                };
            }

            // รอบของ command มาจาก URL (prop) ไม่ใช่ค่าตั้งต้นของฟอร์ม
            const commands = buildMeterRecordCommands(
                filteredRooms.filter((room) => !lockedRoomIds.has(room.id)),
                {...config, cycleMonth, cycleYear},
            );

            if (commands.length === 0) {
                return {
                    success: false,
                    code: "CLIENT_ERROR",
                    statusCode: 400,
                    message: "กรุณากรอกเลขมิเตอร์อย่างน้อย 1 รายการ",
                };
            }
            const invalid = commands.find((cmd) => cmd.currReading < cmd.prevReading);
            if (invalid) {
                return {
                    success: false,
                    code: "CLIENT_ERROR",
                    statusCode: 400,
                    message: "เลขปัจจุบันต้องมากกว่าหรือเท่ากับเลขครั้งก่อน",
                };
            }

            return await meterRecordCreateAction(commands);
        },
        () => router.refresh(),
        t(MessageKeyMap.success.save),
    );

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSave)}>
                <div className="mb-6" data-tour="meter-header">
                    <h1 className="text-2xl font-bold text-foreground md:text-3xl">บันทึกมิเตอร์</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        กรอกเลขมิเตอร์น้ำและไฟฟ้าตามรอบบิล แล้วบันทึกเป็น MeterRecord
                    </p>
                </div>

                <MeterRecordAlerts
                    isRecordAllowed={isRecordAllowed}
                    isBillingLocked={isBillingLocked}
                    draftRoomNames={lockedRoomNames.draft}
                    publishedRoomNames={lockedRoomNames.published}
                />

                {isNavigating ? (
                    <MeterRecordSkeleton/>
                ) : (
                    <>
                        <MeterProgressCard
                            filledCount={filledCount}
                            totalRooms={totalRooms}
                            cycleMonth={cycleMonth}
                            cycleYear={cycleYear}
                            progressPercent={progressPercent}
                        />

                        <MeterFilterCard
                            control={control}
                            cycleMonth={cycleMonth}
                            cycleYear={cycleYear}
                            onCycleChange={handleCycleChange}
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            statusFilter={statusFilter}
                            onStatusFilterChange={setStatusFilter}
                        />

                        {/* APP-04a — เดือนแรกช่องเลขก่อนหน้าว่าง บอกครั้งเดียวเหนือรายการ (ไม่ใส่ทุกช่อง) */}
                        {filteredRooms.some((room) => room.isPrevWaterEditable || room.isPrevElectricEditable) && (
                            <div className="mb-3"><PrevReadingHint/></div>
                        )}

                        <MeterMobileList
                            rooms={filteredRooms}
                            typeFilter={typeFilter}
                            isInputDisabled={isInputDisabled}
                            onFieldChange={handleFieldChange}
                        />

                        <MeterRecordTable
                            rooms={filteredRooms}
                            typeFilter={typeFilter}
                            cycleMonth={cycleMonth}
                            cycleYear={cycleYear}
                            isInputDisabled={isInputDisabled}
                            onFieldChange={handleFieldChange}
                        />
                    </>
                )}
                <SaveActionBar
                    filledCount={filledCount}
                    totalRooms={totalRooms}
                    isSaving={isSaving}
                    canSave={canAdd && !isSaving && !isNavigating && filledCount > 0 && isRecordAllowed}
                    isBillingLocked={isBillingLocked}
                />
                <div className="h-20 sm:hidden"/>
            </form>
        </Form>
    );
}
