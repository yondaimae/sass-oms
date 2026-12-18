'use client'

import {UseFormReturn} from "react-hook-form";
import {Building2} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Checkbox} from "@/components/ui/checkbox";
import {Accordion, AccordionContent, AccordionItem, AccordionTrigger} from "@/components/ui/accordion";
import {cn} from "@/server/share/libs/helper";
import {GeneratedRoomName} from "@/server/rooms/domain/services/roomBatchGenerate.service";
import {
    buildingNameForIndex,
    makeBuildings,
    makeFloors,
    RoomBatchFormValues,
} from "./roomBatchForm.shared";

const PREVIEW_EXAMPLE_COUNT = 2;

interface RoomBatchRoomsStepProps {
    form: UseFormReturn<RoomBatchFormValues>;
    buildings: RoomBatchFormValues["buildings"];
    includeBuildingName: boolean;
    includeFloorNumber: boolean;
    applyExclusionToAllBuildings: boolean;
    previewByBuilding: GeneratedRoomName[][];
    buildingDotColorClass: (buildingName: string) => string;
    buildingAccentBorderClass: (buildingName: string) => string;
}

export function RoomBatchRoomsStep({
                                       form,
                                       buildings,
                                       includeBuildingName,
                                       includeFloorNumber,
                                       applyExclusionToAllBuildings,
                                       previewByBuilding,
                                       buildingDotColorClass,
                                       buildingAccentBorderClass,
                                   }: RoomBatchRoomsStepProps) {
    const handleBuildingCountChange = (value: number) => {
        const count = Math.max(1, value || 1);
        const prev = form.getValues("buildings");
        if (count === prev.length) return;
        if (count > prev.length) {
            const extra = makeBuildings(count - prev.length).map((b, i) => ({
                ...b,
                name: buildingNameForIndex(prev.length + i),
            }));
            form.setValue("buildings", [...prev, ...extra], {shouldValidate: true});
            return;
        }
        form.setValue("buildings", prev.slice(0, count), {shouldValidate: true});
    };

    // สร้าง array ของ "buildings" ทั้งก้อนใหม่เสมอ (ไม่ setValue ทับแค่ path ย่อยอย่าง
    // `buildings.${i}.floors` หรือ `...roomCount`) — react-hook-form มักคงอ้างอิง (reference) เดิมของ
    // array ระดับบนไว้เมื่อ setValue ที่ path ย่อยลึกๆ ทำให้ useMemo ที่ depend on `buildings` (เช่น
    // previewByBuilding) ไม่ recompute ตาม แม้ค่าจริงข้างในจะเปลี่ยนแล้วก็ตาม
    const handleFloorCountChange = (buildingIndex: number, floorCount: number) => {
        const count = Math.max(1, floorCount || 1);
        const prev = form.getValues("buildings");
        const floors = makeFloors(count).map((f, fi) => prev[buildingIndex].floors[fi] ?? f);
        const next = prev.map((b, i) => (i === buildingIndex ? {...b, floors} : b));
        form.setValue("buildings", next, {shouldValidate: true});
    };

    // ชื่ออาคารเป็น controlled input ที่ setValue ทั้ง array ใหม่ (ไม่ใช้ form.register) — register จะแก้ค่าใน
    // form state แบบ in-place ทำให้ array `buildings` อ้างอิงเดิม useMemo ของ preview/generation ไม่ recompute
    // (เหตุผลเดียวกับ handleFloorCountChange) ผลคือเปลี่ยนชื่ออาคารแล้วตัวอย่างเลขห้องไม่อัปเดต
    const updateBuildingName = (buildingIndex: number, name: string) => {
        const prev = form.getValues("buildings");
        const next = prev.map((b, i) => (i === buildingIndex ? {...b, name} : b));
        form.setValue("buildings", next, {shouldValidate: true});
    };

    const updateFloorRoomCount = (buildingIndex: number, floorIndex: number, roomCount: number) => {
        // เคลียร์ช่องกรอกชั่วคราว (retype เลขใหม่) ทำให้ parseInt คืน NaN — clamp เป็น 1 เหมือน
        // handleBuildingCountChange/handleFloorCountChange กันไม่ให้ NaN หลุดเข้า state แล้วทำให้ preview/
        // จำนวนห้องที่ generate จริงหายไปเงียบๆ
        const count = Math.max(1, roomCount || 1);
        const prev = form.getValues("buildings");
        const next = prev.map((b, i) => (i !== buildingIndex ? b : {
            ...b,
            floors: b.floors.map((f, fi) => (fi === floorIndex ? {...f, roomCount: count} : f)),
        }));
        form.setValue("buildings", next, {shouldValidate: true});
    };

    // สร้าง array buildings ก้อนใหม่ทั้งก้อนเสมอ (เหตุผลเดียวกับ handleFloorCountChange ด้านบน)
    const updateFloorExcluded = (buildingIndex: number, floorIndex: number, excludedRaw: string) => {
        const prev = form.getValues("buildings");
        const next = prev.map((b, i) => (i !== buildingIndex ? b : {
            ...b,
            floors: b.floors.map((f, fi) => (fi === floorIndex ? {...f, excludedRaw} : f)),
        }));
        form.setValue("buildings", next, {shouldValidate: true});
    };

    return (
        <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Building2 className="h-5 w-5"/>
                </span>
                <CardTitle>สร้างห้องพัก</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="flex flex-wrap gap-6">
                    <div className="space-y-1.5">
                        <Label htmlFor="building-count">จำนวนอาคาร</Label>
                        <Input
                            id="building-count"
                            type="number"
                            min={1}
                            value={buildings.length}
                            onChange={(e) => handleBuildingCountChange(parseInt(e.target.value, 10))}
                            className="w-24"
                        />
                    </div>
                    <div className="space-y-1.5">
                        {/* render ทั้งสองโหมดไว้เสมอแล้ว disable โหมดที่ไม่ active แทนการซ่อน — กัน layout ขยับตอนสลับ checkbox */}
                        <Label htmlFor="excluded-room-numbers">ยกเว้นเลขห้อง</Label>
                        <Input
                            id="excluded-room-numbers"
                            type="text"
                            placeholder="เช่น 13"
                            className="w-32"
                            disabled={!applyExclusionToAllBuildings}
                            {...form.register("excludedRaw")}
                        />
                        <label className="flex items-center gap-2 text-sm">
                            <Checkbox
                                checked={applyExclusionToAllBuildings}
                                onCheckedChange={(checked) => form.setValue("applyExclusionToAllBuildings", checked === true)}
                            />
                            ใช้กับทุกอาคาร
                        </label>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <Label>รูปแบบ</Label>
                    <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-2 text-sm">
                            <Checkbox
                                checked={includeBuildingName}
                                onCheckedChange={(checked) => form.setValue("includeBuildingName", checked === true)}
                            />
                            ชื่ออาคาร
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                            <Checkbox
                                checked={includeFloorNumber}
                                onCheckedChange={(checked) => form.setValue("includeFloorNumber", checked === true)}
                            />
                            เลขชั้น
                        </label>
                    </div>
                </div>

                <div className="space-y-3">
                    {buildings.map((building, buildingIndex) => (
                        <Accordion
                            key={buildingIndex}
                            type="multiple"
                            defaultValue={[`building-${buildingIndex}`]}
                            className={cn(
                                "overflow-hidden rounded-lg border border-l-4 shadow-sm",
                                buildingAccentBorderClass(building.name),
                            )}
                        >
                            <AccordionItem value={`building-${buildingIndex}`} className="border-b-0">
                                <AccordionTrigger className="rounded-t-lg bg-muted/50 px-4 py-3 hover:bg-muted/70 hover:no-underline data-[state=open]:border-b">
                                    <span className="flex flex-1 flex-wrap items-center gap-4 pr-2">
                                        <span className="flex items-center gap-2">
                                            <span
                                                aria-hidden="true"
                                                className={cn("h-2.5 w-2.5 shrink-0 rounded-full", buildingDotColorClass(building.name))}
                                            />
                                            <Label htmlFor={`building-name-${buildingIndex}`} onClick={(e) => e.stopPropagation()}>ชื่ออาคาร</Label>
                                            <Input
                                                id={`building-name-${buildingIndex}`}
                                                onClick={(e) => e.stopPropagation()}
                                                className="w-20 bg-background"
                                                value={building.name}
                                                onChange={(e) => updateBuildingName(buildingIndex, e.target.value)}
                                            />
                                        </span>
                                        <span className="flex items-center gap-2">
                                            <Label htmlFor={`floor-count-${buildingIndex}`} onClick={(e) => e.stopPropagation()}>จำนวนชั้น</Label>
                                            <Input
                                                id={`floor-count-${buildingIndex}`}
                                                type="number"
                                                min={1}
                                                value={building.floors.length}
                                                onClick={(e) => e.stopPropagation()}
                                                onChange={(e) => handleFloorCountChange(buildingIndex, parseInt(e.target.value, 10))}
                                                className="w-20 bg-background"
                                            />
                                        </span>
                                    </span>
                                </AccordionTrigger>
                                <AccordionContent className="px-4 pb-4">
                                    <table className="w-full text-sm">
                                        <thead>
                                        <tr className="text-left text-muted-foreground">
                                            <th className="py-1 pr-4 font-normal">ชั้นที่</th>
                                            <th className="py-1 pr-4 font-normal">จำนวนห้อง</th>
                                            <th className="py-1 pr-4 font-normal">ยกเว้นเลขห้อง</th>
                                            <th className="py-1 font-normal">ตัวอย่าง</th>
                                        </tr>
                                        </thead>
                                        <tbody>
                                        {building.floors.map((floor, floorIndex) => (
                                            <tr key={floorIndex}>
                                                <td className="py-1 pr-4">ชั้นที่ {floor.floorNumber}</td>
                                                <td className="py-1 pr-4">
                                                    <Input
                                                        type="number"
                                                        min={1}
                                                        aria-label={`จำนวนห้อง ชั้นที่ ${floor.floorNumber}`}
                                                        value={floor.roomCount}
                                                        onChange={(e) => updateFloorRoomCount(buildingIndex, floorIndex, parseInt(e.target.value, 10))}
                                                        className="w-24"
                                                    />
                                                </td>
                                                <td className="py-1 pr-4">
                                                    <Input
                                                        type="text"
                                                        placeholder="เช่น 4"
                                                        aria-label={`ยกเว้นเลขห้อง ชั้นที่ ${floor.floorNumber}`}
                                                        value={floor.excludedRaw}
                                                        disabled={applyExclusionToAllBuildings}
                                                        onChange={(e) => updateFloorExcluded(buildingIndex, floorIndex, e.target.value)}
                                                        className="w-28"
                                                    />
                                                </td>
                                                <td className="py-1 text-muted-foreground">
                                                    {(previewByBuilding[buildingIndex] ?? [])
                                                        .filter((r) => r.floorNumber === floor.floorNumber)
                                                        .slice(0, PREVIEW_EXAMPLE_COUNT)
                                                        .map((r) => r.name)
                                                        .join(", ")}
                                                </td>
                                            </tr>
                                        ))}
                                        </tbody>
                                    </table>
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}
