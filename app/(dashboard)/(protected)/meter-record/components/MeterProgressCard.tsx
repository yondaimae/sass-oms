'use client'

import {Calculator} from "lucide-react";
import {Card, CardContent} from "@/components/ui/card";

interface MeterProgressCardProps {
    filledCount: number;
    totalRooms: number;
    cycleMonth: number;
    cycleYear: number;
    progressPercent: number;
}

export function MeterProgressCard({filledCount, totalRooms, cycleMonth, cycleYear, progressPercent}: MeterProgressCardProps) {
    return (
        <Card className="mb-6 border-[var(--primary-light)] bg-[var(--primary-light)]/30">
            <CardContent className="py-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary">
                            <Calculator className="h-5 w-5 text-primary-foreground"/>
                        </div>
                        <div>
                            <p className="text-sm font-medium text-foreground">ความคืบหน้าการกรอก</p>
                            <p className="text-xs text-muted-foreground">
                                กรอกครบ {filledCount} จาก {totalRooms} ห้อง <br/>
                                รอบบิล {String(cycleMonth).padStart(2, "0")}/{cycleYear}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted sm:w-48 sm:flex-initial">
                            <div
                                className="h-full bg-primary transition-all duration-300"
                                style={{width: `${progressPercent}%`}}
                            />
                        </div>
                        <span className="text-sm font-semibold text-primary">{progressPercent}%</span>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
