'use client'

import {useMemo} from "react";
import {UseFormReturn} from "react-hook-form";
import {Plus, Minus, CheckCheck, X, Wallet} from "lucide-react";
import {t} from "i18next";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Button} from "@/components/ui/button";
import {cn} from "@/server/share/libs/helper";
import {GeneratedRoomName} from "@/server/rooms/domain/services/roomBatchGenerate.service";
import {groupRoomsByFloor, RoomBatchFormValues} from "./roomBatchForm.shared";
import {RoomBatchFloorRows} from "./RoomBatchFloorRows";

interface RoomBatchPriceStepProps {
    form: UseFormReturn<RoomBatchFormValues>;
    allGeneratedRooms: GeneratedRoomName[];
    priceTiers: RoomBatchFormValues["priceTiers"];
    buildingDotColorClass: (buildingName: string) => string;
}

export function RoomBatchPriceStep({form, allGeneratedRooms, priceTiers, buildingDotColorClass}: RoomBatchPriceStepProps) {
    const groups = useMemo(() => groupRoomsByFloor(allGeneratedRooms), [allGeneratedRooms]);

    // ห้องหนึ่งอยู่ได้แค่เรทราคาเดียว (ตรงกับ business rule ฝั่ง backend) — ใช้ map นี้ตัดสินว่าชิปไหน
    // ถูกจับจองโดยเรทราคาอื่นอยู่แล้ว
    const roomNameToTierIndex = useMemo(() => {
        const map = new Map<string, number>();
        priceTiers.forEach((tier, tierIndex) => {
            tier.roomNumbers.forEach((name) => map.set(name, tierIndex));
        });
        return map;
    }, [priceTiers]);

    const handleToggleRoomInTier = (tierIndex: number, roomName: string) => {
        const current = form.getValues("priceTiers");
        const updated = current.map((tier, i) => {
            if (i === tierIndex) {
                const isSelected = tier.roomNumbers.includes(roomName);
                return {
                    ...tier,
                    roomNumbers: isSelected
                        ? tier.roomNumbers.filter((n) => n !== roomName)
                        : [...tier.roomNumbers, roomName],
                };
            }
            // ห้องที่ถูกจับจองจากเรทราคาอื่นอยู่ ให้ย้ายมาเรทนี้แทน (ไม่ปล่อยให้ซ้ำ 2 เรท)
            return {...tier, roomNumbers: tier.roomNumbers.filter((n) => n !== roomName)};
        });
        form.setValue("priceTiers", updated, {shouldValidate: true});
    };

    // ปุ่ม "เลือกทั้งหมด" ต่อเรทราคา — ย้ายห้องที่ generate ได้ทั้งหมดมาอยู่เรทนี้เรทเดียว (ดึงออกจากเรทอื่นให้
    // อัตโนมัติ) ใช้บ่อยที่สุดกับกรณีทุกห้องราคาเท่ากัน ไม่ต้องกดเลือกทีละชิป
    const handleSelectAllForTier = (tierIndex: number) => {
        const allNames = allGeneratedRooms.map((r) => r.name);
        const current = form.getValues("priceTiers");
        const updated = current.map((tier, i) => ({
            ...tier,
            roomNumbers: i === tierIndex ? allNames : tier.roomNumbers.filter((n) => !allNames.includes(n)),
        }));
        form.setValue("priceTiers", updated, {shouldValidate: true});
    };

    const handleClearTierSelection = (tierIndex: number) => {
        const current = form.getValues("priceTiers");
        const updated = current.map((tier, i) => (i === tierIndex ? {...tier, roomNumbers: []} : tier));
        form.setValue("priceTiers", updated, {shouldValidate: true});
    };

    const addPriceTier = () => {
        const prev = form.getValues("priceTiers");
        form.setValue("priceTiers", [...prev, {baseRent: "", roomNumbers: []}], {shouldValidate: true});
    };
    const removePriceTier = (index: number) => {
        const prev = form.getValues("priceTiers");
        if (prev.length <= 1) return;
        form.setValue("priceTiers", prev.filter((_, i) => i !== index), {shouldValidate: true});
    };

    return (
        <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
                <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        <Wallet className="h-5 w-5"/>
                    </span>
                    <CardTitle>ราคาห้องพัก</CardTitle>
                </div>
                <Button
                    type="button"
                    size="icon"
                    className="rounded-full shadow-sm shadow-primary/30 hover:shadow-md"
                    onClick={addPriceTier}
                    aria-label="เพิ่มเรทราคา"
                >
                    <Plus className="h-4 w-4"/>
                </Button>
            </CardHeader>
            <CardContent className="space-y-4">
                {allGeneratedRooms.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        ยังไม่มีห้องพักให้เลือก — กลับไปกำหนดอาคารและจำนวนชั้นในขั้นตอนสร้างห้องก่อน
                    </p>
                )}
                {priceTiers.map((tier, index) => {
                    const roomCount = tier.roomNumbers.length;
                    return (
                        <div
                            key={index}
                            className="space-y-4 rounded-lg border bg-gradient-to-br from-background to-muted/30 p-4 shadow-sm transition-colors hover:border-primary/30"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="flex items-center gap-3">
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/30">
                                        {index + 1}
                                    </span>
                                    <div className="space-y-1.5">
                                        <Label htmlFor={`price-tier-rate-${index}`}>เรทราคา (บาท/เดือน)</Label>
                                        <Input
                                            id={`price-tier-rate-${index}`}
                                            type="number"
                                            aria-label={`เรทราคา ${index + 1}`}
                                            className="w-36"
                                            {...form.register(`priceTiers.${index}.baseRent`)}
                                        />
                                        {form.formState.errors.priceTiers?.[index]?.baseRent && (
                                            <p className="text-xs text-destructive">
                                                {t(form.formState.errors.priceTiers[index]?.baseRent?.message as string)}
                                            </p>
                                        )}
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    onClick={() => removePriceTier(index)}
                                    disabled={priceTiers.length === 1}
                                    aria-label={`ลบเรทราคา ${index + 1}`}
                                >
                                    <Minus className="h-4 w-4"/>
                                </Button>
                            </div>

                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label>เลขห้อง ({roomCount} ห้อง)</Label>
                                    <div className="flex gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-7 gap-1.5 border-primary/30 bg-primary/5 px-2 text-xs text-primary hover:bg-primary/10 hover:text-primary"
                                            onClick={() => handleSelectAllForTier(index)}
                                            disabled={allGeneratedRooms.length === 0}
                                        >
                                            <CheckCheck className="h-3.5 w-3.5"/>
                                            เลือกทั้งหมด
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 gap-1.5 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                                            onClick={() => handleClearTierSelection(index)}
                                            disabled={roomCount === 0}
                                        >
                                            <X className="h-3.5 w-3.5"/>
                                            ล้างที่เลือก
                                        </Button>
                                    </div>
                                </div>
                                <div aria-label={`เลขห้อง เรทราคา ${index + 1}`}>
                                    <RoomBatchFloorRows
                                        groups={groups}
                                        renderChip={(room) => {
                                            const assignedTierIndex = roomNameToTierIndex.get(room.name);
                                            const isSelectedHere = assignedTierIndex === index;
                                            const isTakenElsewhere = assignedTierIndex !== undefined && !isSelectedHere;
                                            return (
                                                <button
                                                    key={room.name}
                                                    type="button"
                                                    onClick={() => handleToggleRoomInTier(index, room.name)}
                                                    title={isTakenElsewhere ? `อยู่ในเรทที่ ${assignedTierIndex + 1} อยู่แล้ว — กดเพื่อย้ายมาที่นี่` : `อาคาร ${room.buildingName}`}
                                                    className={cn(
                                                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-all",
                                                        isSelectedHere
                                                            ? "border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/30"
                                                            : isTakenElsewhere
                                                                ? "border-muted-foreground/30 bg-muted text-muted-foreground"
                                                                : "border-input bg-background text-foreground hover:border-primary/40 hover:bg-muted",
                                                    )}
                                                >
                                                    <span
                                                        aria-hidden="true"
                                                        data-testid={`building-dot-${room.buildingName}`}
                                                        className={cn(
                                                            "h-2 w-2 shrink-0 rounded-full",
                                                            buildingDotColorClass(room.buildingName),
                                                            // เมื่อชิปถูกเลือก (bg-primary ทึบ) สีจุดของบางอาคาร (เช่น emerald) ใกล้เคียงกับสี
                                                            // primary ของธีมมาก จนแยกไม่ออกจากพื้นชิป — ใส่ ring สีขาวคาดไว้เสมอตอน selected
                                                            // เพื่อให้จุดเด่นออกมาจากพื้นหลังชิปไม่ว่าจะสีอะไรก็ตาม
                                                            isSelectedHere && "ring-2 ring-primary-foreground",
                                                        )}
                                                    />
                                                    {room.name}
                                                </button>
                                            );
                                        }}
                                    />
                                </div>
                            </div>
                        </div>
                    );
                })}
            </CardContent>
        </Card>
    );
}
