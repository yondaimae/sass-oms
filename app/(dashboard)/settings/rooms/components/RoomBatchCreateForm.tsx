'use client'

import {useEffect, useMemo, useRef, useState} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {Button} from "@/components/ui/button";
import {MessageKeyMap} from "@/messages";
import {t} from "i18next";
import {useFormAction} from "@/hooks/useFormAction";
import {roomBatchCreateAction} from "@/server/rooms/infrastructure/actions/roomBatchCreate.action";
import {RoomBatchCreateCommand} from "@/server/rooms/applications/dto/room.dto";
import {
    BUILDING_ACCENT_BORDER_CLASSES,
    BUILDING_DOT_COLOR_CLASSES,
    findUnpricedRooms,
    generateService,
    makeBuildings,
    pruneSelections,
    resolveExclusions,
    ROOM_BATCH_STEPS,
    RoomBatchFormValues,
    roomBatchFormSchema,
    RoomBatchStep,
} from "./roomBatchForm.shared";
import {RoomBatchStepper} from "./RoomBatchStepper";
import {RoomBatchRoomsStep} from "./RoomBatchRoomsStep";
import {RoomBatchStatusStep} from "./RoomBatchStatusStep";
import {RoomBatchPriceStep} from "./RoomBatchPriceStep";
import {RoomBatchSummaryStep} from "./RoomBatchSummaryStep";

export interface RoomBatchCreateFormProps {
    onSuccess?: () => void;
}

const LAST_STEP: RoomBatchStep = 4;

export default function RoomBatchCreateForm({onSuccess}: RoomBatchCreateFormProps) {
    const form = useForm<RoomBatchFormValues>({
        resolver: zodResolver(roomBatchFormSchema),
        defaultValues: {
            excludedRaw: "",
            includeBuildingName: true,
            includeFloorNumber: true,
            applyExclusionToAllBuildings: true,
            buildings: makeBuildings(1),
            priceTiers: [{baseRent: "", roomNumbers: []}],
            occupiedRoomNumbers: [],
        },
    });
    const [step, setStep] = useState<RoomBatchStep>(1);
    const formRef = useRef<HTMLFormElement>(null);
    const previousStepRef = useRef<RoomBatchStep>(step);

    const buildings = form.watch("buildings");
    const excludedRaw = form.watch("excludedRaw");
    const includeBuildingName = form.watch("includeBuildingName");
    const includeFloorNumber = form.watch("includeFloorNumber");
    const applyExclusionToAllBuildings = form.watch("applyExclusionToAllBuildings");
    const priceTiers = form.watch("priceTiers");
    const occupiedRoomNumbers = form.watch("occupiedRoomNumbers");

    const resolved = useMemo(
        () => resolveExclusions({applyExclusionToAllBuildings, excludedRaw, buildings}),
        [applyExclusionToAllBuildings, excludedRaw, buildings],
    );

    // ตัวอย่างเลขห้องต่ออาคารในตารางชั้นของ step 1 — generate ทีละอาคาร ถ้าอาคารไหนชื่อชนกันเองก็คืน [] เฉพาะอาคารนั้น
    const previewByBuilding = useMemo(
        () => resolved.buildings.map((building) => {
            try {
                return generateService.generate({
                    includeBuildingName,
                    includeFloorNumber,
                    excludedLocalSeqNumbers: resolved.excludedLocalSeqNumbers,
                    buildings: [building],
                });
            } catch {
                return [];
            }
        }),
        [resolved, includeBuildingName, includeFloorNumber],
    );

    // generate ทุกอาคารพร้อมกันเหมือนที่ backend ทำ — จับชื่อห้องที่ชนกันข้ามอาคาร/ชั้นได้ก่อน submit (ชื่อชนกัน =
    // ไม่มีห้องให้เลือกใน step ถัดไปเลย) ห้องพักที่เลือกได้ใน step 2/3 มาจากที่ generate ในฟอร์มนี้เท่านั้น
    // (ไม่ดึงห้องที่มีอยู่แล้วในระบบมาปน — เลขห้องที่ชนกับห้องเดิมจะโดน backend reject อยู่แล้ว)
    const generation = useMemo(() => {
        try {
            return {
                ok: true as const,
                rooms: generateService.generate({
                    includeBuildingName,
                    includeFloorNumber,
                    excludedLocalSeqNumbers: resolved.excludedLocalSeqNumbers,
                    buildings: resolved.buildings,
                }),
            };
        } catch {
            return {ok: false as const, rooms: []};
        }
    }, [resolved, includeBuildingName, includeFloorNumber]);
    const allGeneratedRooms = generation.rooms;

    // ตัดชื่อห้องที่ไม่ได้ generate อยู่แล้วออกจากราคา/สถานะทันทีที่รายชื่อห้องเปลี่ยน (เช่น user ย้อนกลับไปลดจำนวนชั้น) —
    // ไม่ตัดตอนชื่อชนกัน (generation ล้มเหลว) เพราะรายชื่อห้องว่างชั่วคราวและจะกลับมาเมื่อแก้รูปแบบชื่อแล้ว
    useEffect(() => {
        if (!generation.ok) return;
        const pruned = pruneSelections(
            {priceTiers: form.getValues("priceTiers"), occupiedRoomNumbers: form.getValues("occupiedRoomNumbers")},
            new Set(generation.rooms.map((room) => room.name)),
        );
        if (!pruned.changed) return;
        form.setValue("priceTiers", pruned.priceTiers, {shouldValidate: true});
        form.setValue("occupiedRoomNumbers", pruned.occupiedRoomNumbers, {shouldValidate: true});
    }, [generation, form]);

    // สีของแต่ละอาคารอิงตำแหน่งใน `buildings` (ตรงกับลำดับที่แสดงใน accordion) ไม่ใช่ hash ของชื่อ —
    // เสถียรกว่า เพราะสีของอาคารที่ 1 คงที่แม้ user จะแก้ชื่ออาคารทีหลัง
    const buildingColorIndexByName = useMemo(() => {
        const map = new Map<string, number>();
        buildings.forEach((building, i) => map.set(building.name, i));
        return map;
    }, [buildings]);

    const buildingDotColorClass = (buildingName: string) => {
        const index = buildingColorIndexByName.get(buildingName) ?? 0;
        return BUILDING_DOT_COLOR_CLASSES[index % BUILDING_DOT_COLOR_CLASSES.length];
    };

    const buildingAccentBorderClass = (buildingName: string) => {
        const index = buildingColorIndexByName.get(buildingName) ?? 0;
        return BUILDING_ACCENT_BORDER_CLASSES[index % BUILDING_ACCENT_BORDER_CLASSES.length];
    };

    // ---- gate ของแต่ละ step: คืนเหตุผลที่ยังไปต่อไม่ได้ (ว่าง = ผ่าน) ----
    // คำนวณใหม่ทุก render (ไม่ useMemo) เพราะราคา (baseRent) ผูกกับ <Input> ผ่าน form.register ซึ่งแก้ค่าใน form
    // state แบบ in-place — array `priceTiers` อ้างอิงเดิมทำให้ memo ที่ depend on มันค้างค่าเก่า ต้นทุนการคำนวณนี้ต่ำมาก
    const step1Messages: string[] = [];
    if (buildings.some((building) => building.name.trim() === "")) {
        step1Messages.push("กรุณากรอกชื่ออาคารให้ครบ");
    }
    if (!generation.ok) {
        step1Messages.push("ชื่อห้องซ้ำกัน กรุณาเปิดใช้ชื่ออาคารหรือเลขชั้นในรูปแบบ");
    }

    const step3Messages: string[] = [];
    if (priceTiers.some((tier) => !(Number(tier.baseRent) > 0))) {
        step3Messages.push("กรุณากรอกเรทราคาให้ครบ (มากกว่า 0)");
    }
    const unpricedRooms = findUnpricedRooms(priceTiers, allGeneratedRooms.map((room) => room.name));
    if (unpricedRooms.length > 0) {
        step3Messages.push(`เหลือ ${unpricedRooms.length} ห้องที่ยังไม่ได้เลือกราคา`);
    }

    const gateMessagesByStep: Record<RoomBatchStep, string[]> = {1: step1Messages, 2: [], 3: step3Messages, 4: []};

    // step สูงสุดที่ไปถึงได้ = ทุก step ก่อนหน้าผ่าน gate แล้ว
    const maxReachableStep: RoomBatchStep = step1Messages.length > 0 ? 1 : step3Messages.length > 0 ? 3 : 4;

    const goToStep = (target: RoomBatchStep) => {
        if (target <= maxReachableStep) setStep(target);
    };

    // เปลี่ยน step แล้วเลื่อนขึ้นบนสุดของฟอร์ม (ไม่ทำตอน render ครั้งแรก)
    useEffect(() => {
        if (previousStepRef.current === step) return;
        previousStepRef.current = step;
        formRef.current?.scrollIntoView?.({block: "start"});
    }, [step]);

    const {isLoading, onSubmit} = useFormAction<RoomBatchFormValues>(
        async (values) => {
            const submitted = resolveExclusions(values);
            const command: RoomBatchCreateCommand = {
                excludedLocalSeqNumbers: submitted.excludedLocalSeqNumbers,
                includeBuildingName: values.includeBuildingName,
                includeFloorNumber: values.includeFloorNumber,
                buildings: submitted.buildings,
                priceTiers: values.priceTiers.map((p) => ({baseRent: Number(p.baseRent), roomNumbers: p.roomNumbers})),
                occupiedRoomNumbers: values.occupiedRoomNumbers,
            };
            return roomBatchCreateAction(command);
        },
        onSuccess,
        t(MessageKeyMap.success.save),
    );

    const currentGateMessages = gateMessagesByStep[step];
    const canAdvance = currentGateMessages.length === 0;
    const nextStepInfo = ROOM_BATCH_STEPS.find((s) => s.step === step + 1);

    return (
        <form
            ref={formRef}
            onSubmit={(e) => {
                // บันทึกได้เฉพาะจาก step สรุปเท่านั้น — กัน Enter ใน input ของ step 1-3 ส่งฟอร์มก่อนเวลา
                if (step !== LAST_STEP) {
                    e.preventDefault();
                    return;
                }
                void form.handleSubmit((values) => onSubmit(values))(e);
            }}
            className="space-y-6"
        >
            <fieldset disabled={isLoading} className="m-0 min-w-0 space-y-6 border-0 p-0">
                <RoomBatchStepper currentStep={step} maxReachableStep={maxReachableStep} onSelect={goToStep}/>

                {step === 1 && (
                    <RoomBatchRoomsStep
                        form={form}
                        buildings={buildings}
                        includeBuildingName={includeBuildingName}
                        includeFloorNumber={includeFloorNumber}
                        applyExclusionToAllBuildings={applyExclusionToAllBuildings}
                        previewByBuilding={previewByBuilding}
                        buildingDotColorClass={buildingDotColorClass}
                        buildingAccentBorderClass={buildingAccentBorderClass}
                    />
                )}
                {step === 2 && (
                    <RoomBatchStatusStep
                        form={form}
                        allGeneratedRooms={allGeneratedRooms}
                        occupiedRoomNumbers={occupiedRoomNumbers}
                    />
                )}
                {step === 3 && (
                    <RoomBatchPriceStep
                        form={form}
                        allGeneratedRooms={allGeneratedRooms}
                        priceTiers={priceTiers}
                        buildingDotColorClass={buildingDotColorClass}
                    />
                )}
                {step === 4 && (
                    <RoomBatchSummaryStep
                        values={{
                            buildings,
                            priceTiers,
                            occupiedRoomNumbers,
                            includeBuildingName,
                            includeFloorNumber,
                            applyExclusionToAllBuildings,
                            excludedRaw,
                        }}
                        allGeneratedRooms={allGeneratedRooms}
                        previewByBuilding={previewByBuilding}
                        onEdit={goToStep}
                    />
                )}

                {currentGateMessages.length > 0 && (
                    <ul role="status" className="space-y-1 text-sm text-destructive">
                        {currentGateMessages.map((message) => (
                            <li key={message}>{message}</li>
                        ))}
                    </ul>
                )}

                <div className="flex items-center justify-between gap-3">
                    <div>
                        {step > 1 && (
                            <Button type="button" variant="outline" onClick={() => goToStep((step - 1) as RoomBatchStep)}>
                                ย้อนกลับ
                            </Button>
                        )}
                    </div>
                    {/* key แยกกันบังคับให้ React ถอดปุ่ม "ถัดไป" แล้วสร้างปุ่ม submit ใหม่ ไม่ใช่ reuse DOM node เดิมแล้วเปลี่ยน
                        type เป็น submit — ไม่งั้นคลิก "ถัดไป: สรุป" ครั้งเดียวจะ submit ฟอร์มทันที (React flush state ก่อน
                        default action ของคลิก ปุ่มที่เพิ่งกลายเป็น submit จึงส่งฟอร์ม) ข้าม step สรุปไปเลย */}
                    {step < LAST_STEP && nextStepInfo ? (
                        <Button
                            key="next-step"
                            type="button"
                            disabled={!canAdvance}
                            onClick={() => goToStep(nextStepInfo.step)}
                        >
                            {`ถัดไป: ${nextStepInfo.label}`}
                        </Button>
                    ) : (
                        <Button
                            key="submit-create"
                            type="submit"
                            size="lg"
                            disabled={isLoading}
                            className="shadow-md shadow-primary/25 transition-shadow hover:shadow-lg"
                        >
                            {isLoading && (
                                <span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>
                            )}
                            {isLoading ? "กำลังสร้าง..." : "สร้างห้องพัก"}
                        </Button>
                    )}
                </div>
            </fieldset>
        </form>
    );
}
