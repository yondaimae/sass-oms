'use client'

import {ClipboardList, Pencil} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {GeneratedRoomName} from "@/server/rooms/domain/services/roomBatchGenerate.service";
import {parseNumberList, RoomBatchFormValues, RoomBatchStep} from "./roomBatchForm.shared";

interface RoomBatchSummaryStepProps {
    values: Pick<RoomBatchFormValues,
        "buildings" | "priceTiers" | "occupiedRoomNumbers" | "includeBuildingName" | "includeFloorNumber"
        | "applyExclusionToAllBuildings" | "excludedRaw">;
    allGeneratedRooms: GeneratedRoomName[];
    previewByBuilding: GeneratedRoomName[][];
    onEdit: (step: RoomBatchStep) => void;
}

const formatBaht = (value: string) => Number(value).toLocaleString("en-US");

function SectionHeader({title, editLabel, onEdit}: { title: string; editLabel: string; onEdit: () => void }) {
    return (
        <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{title}</h3>
            <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2 text-xs"
                aria-label={editLabel}
                onClick={onEdit}
            >
                <Pencil className="h-3.5 w-3.5"/>
                แก้ไข
            </Button>
        </div>
    );
}

export function RoomBatchSummaryStep({values, allGeneratedRooms, previewByBuilding, onEdit}: RoomBatchSummaryStepProps) {
    const occupiedSet = new Set(values.occupiedRoomNumbers);
    const occupiedCount = allGeneratedRooms.filter((room) => occupiedSet.has(room.name)).length;
    const vacantCount = allGeneratedRooms.length - occupiedCount;

    const exclusionText = values.applyExclusionToAllBuildings
        ? parseNumberList(values.excludedRaw).join(", ")
        : values.buildings
            .flatMap((building) => building.floors
                .filter((floor) => parseNumberList(floor.excludedRaw).length > 0)
                .map((floor) => `${building.name} ชั้น ${floor.floorNumber}: ${parseNumberList(floor.excludedRaw).join(", ")}`))
            .join(" · ");

    const namePattern = [
        values.includeBuildingName ? "ชื่ออาคาร" : null,
        values.includeFloorNumber ? "เลขชั้น" : null,
        "ลำดับห้อง",
    ].filter(Boolean).join(" + ");

    return (
        <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <ClipboardList className="h-5 w-5"/>
                </span>
                <CardTitle>สรุปก่อนบันทึก</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
                <section className="space-y-2 rounded-lg border p-4">
                    <SectionHeader title="สร้างห้อง" editLabel="แก้ไข สร้างห้อง" onEdit={() => onEdit(1)}/>
                    <p className="text-sm">
                        ห้องทั้งหมด <span data-testid="summary-total-rooms" className="font-semibold">{allGeneratedRooms.length} ห้อง</span>
                    </p>
                    <ul className="space-y-1 text-sm text-muted-foreground">
                        {values.buildings.map((building, index) => (
                            <li key={index} data-testid={`summary-building-${building.name}`}>
                                {`อาคาร ${building.name} — ${building.floors.length} ชั้น · ${(previewByBuilding[index] ?? []).length} ห้อง`}
                            </li>
                        ))}
                    </ul>
                    <p className="text-xs text-muted-foreground">รูปแบบชื่อ: {namePattern}</p>
                    {exclusionText && (
                        <p className="text-xs text-muted-foreground">ยกเว้นเลขห้อง: {exclusionText}</p>
                    )}
                </section>

                <section className="space-y-2 rounded-lg border p-4">
                    <SectionHeader title="สถานะห้อง" editLabel="แก้ไข สถานะ" onEdit={() => onEdit(2)}/>
                    <p className="text-sm">
                        มีผู้เช่าแล้ว <span data-testid="summary-occupied-rooms" className="font-semibold">{occupiedCount} ห้อง</span>
                        {" · "}
                        ว่าง <span data-testid="summary-vacant-rooms" className="font-semibold">{vacantCount} ห้อง</span>
                    </p>
                </section>

                <section className="space-y-2 rounded-lg border p-4">
                    <SectionHeader title="ราคาห้อง" editLabel="แก้ไข ราคา" onEdit={() => onEdit(3)}/>
                    <ul className="space-y-1 text-sm">
                        {values.priceTiers.map((tier, index) => (
                            <li key={index} data-testid={`summary-tier-${index + 1}`}>
                                {`เรท ${index + 1}: ${formatBaht(tier.baseRent)} บาท/เดือน × ${tier.roomNumbers.length} ห้อง`}
                            </li>
                        ))}
                    </ul>
                </section>
            </CardContent>
        </Card>
    );
}
