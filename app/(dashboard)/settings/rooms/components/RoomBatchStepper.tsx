'use client'

import {Check} from "lucide-react";
import {cn} from "@/server/share/libs/helper";
import {ROOM_BATCH_STEPS, RoomBatchStep} from "./roomBatchForm.shared";

interface RoomBatchStepperProps {
    currentStep: RoomBatchStep;
    // step สูงสุดที่ไปถึงได้ตอนนี้ = ทุก step ก่อนหน้าผ่าน validation แล้ว — step ที่เกินนี้ disable กันข้ามไปโดยข้อมูลไม่ครบ
    maxReachableStep: RoomBatchStep;
    onSelect: (step: RoomBatchStep) => void;
}

export function RoomBatchStepper({currentStep, maxReachableStep, onSelect}: RoomBatchStepperProps) {
    return (
        <nav aria-label="ขั้นตอนการสร้างห้องพัก">
            <ol className="flex items-center gap-2">
                {ROOM_BATCH_STEPS.map(({step, label}, index) => {
                    const isCurrent = step === currentStep;
                    const isDone = step < currentStep;
                    const isLast = index === ROOM_BATCH_STEPS.length - 1;
                    return (
                        <li key={step} className={cn("flex items-center gap-2", !isLast && "flex-1")}>
                            <button
                                type="button"
                                aria-label={`ขั้นตอนที่ ${step}: ${label}`}
                                aria-current={isCurrent ? "step" : undefined}
                                disabled={step > maxReachableStep}
                                onClick={() => onSelect(step)}
                                className={cn(
                                    "flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm transition-colors",
                                    "disabled:cursor-not-allowed disabled:opacity-50",
                                    isCurrent ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted",
                                )}
                            >
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                                        isCurrent && "border-primary bg-primary text-primary-foreground",
                                        isDone && "border-primary bg-primary/10 text-primary",
                                    )}
                                >
                                    {isDone ? <Check className="h-3.5 w-3.5"/> : step}
                                </span>
                                <span className={cn(!isCurrent && "hidden sm:inline")}>{label}</span>
                            </button>
                            {!isLast && <span aria-hidden="true" className="h-px flex-1 bg-border"/>}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
