'use client'

import {Droplets, Lock, Zap} from "lucide-react";
import {Card, CardContent} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Badge} from "@/components/ui/badge";
import {formatReading, normalizeDecimalInput, MeterTypeFilter, RoomMeterData} from "./meterRecord.types";

interface MeterCardProps {
    room: RoomMeterData;
    typeFilter: MeterTypeFilter;
    disabled: boolean;
    onWaterChange: (value: string) => void;
    onElectricChange: (value: string) => void;
    onPrevWaterChange: (value: string) => void;
    onPrevElectricChange: (value: string) => void;
}

export function MeterCard({
    room,
    typeFilter,
    disabled,
    onWaterChange,
    onElectricChange,
    onPrevWaterChange,
    onPrevElectricChange,
}: MeterCardProps) {
    const showWater = typeFilter === "all" || typeFilter === "WATER";
    const showElectric = typeFilter === "all" || typeFilter === "ELECTRIC";
    const isComplete = (!showWater || room.currentWater !== "") && (!showElectric || room.currentElectric !== "");

    return (
        <Card className={`overflow-hidden ${isComplete ? "border-primary/30 bg-primary/5" : ""}`}>
            <CardContent className="p-4">
                <div className="mb-4 flex items-start justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="text-lg font-bold text-foreground">ห้อง {room.roomNumber}</span>
                            {disabled && (
                                <Lock className="h-3.5 w-3.5 text-muted-foreground"/>
                            )}
                        </div>
                        <p className="text-sm text-muted-foreground">บันทึกเลขมิเตอร์ประจำรอบบิล</p>
                    </div>
                    {isComplete ? (
                        <Badge className="bg-primary/10 text-primary hover:bg-primary/20">ครบแล้ว</Badge>
                    ) : (
                        <Badge variant="secondary" className="text-muted-foreground">รอบันทึก</Badge>
                    )}
                </div>

                {showWater && (
                    <div className="mb-3 rounded-lg bg-[var(--accent-teal-light)]/50 p-3">
                        <div className="mb-2 flex items-center gap-2">
                            <Droplets className="h-4 w-4 text-[var(--accent-teal)]"/>
                            <span className="text-sm font-medium text-foreground">น้ำ</span>
                        </div>
                        <div className="flex items-center gap-3">
                            <div className="flex-1">
                                <p className="text-[10px] text-muted-foreground">ครั้งก่อน</p>
                                {room.isPrevWaterEditable ? (
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        placeholder="0"
                                        value={room.prevWaterInput}
                                        onChange={(event) => {
                                            if (normalizeDecimalInput(event.target.value)) onPrevWaterChange(event.target.value);
                                        }}
                                        disabled={disabled}
                                        className="h-8 border-[var(--accent-teal)]/30 bg-white text-center font-mono focus:border-[var(--accent-teal)] focus:ring-[var(--accent-teal)]"
                                    />
                                ) : (
                                    <p className="font-mono text-sm font-medium text-muted-foreground">
                                        {formatReading(room.prevWater)}
                                    </p>
                                )}
                            </div>
                            <div className="flex-1">
                                <p className="text-[10px] text-muted-foreground">ปัจจุบัน</p>
                                <Input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0"
                                    value={room.currentWater}
                                    onChange={(event) => {
                                        if (normalizeDecimalInput(event.target.value)) onWaterChange(event.target.value);
                                    }}
                                    disabled={disabled}
                                    className="h-8 border-[var(--accent-teal)]/30 bg-white text-center font-mono focus:border-[var(--accent-teal)] focus:ring-[var(--accent-teal)]"
                                />
                            </div>
                        </div>
                    </div>
                )}

                {showElectric && (
                    <div className="rounded-lg bg-[var(--accent-yellow-light)]/50 p-3">
                        <div className="mb-2 flex items-center gap-2">
                            <Zap className="h-4 w-4 text-[var(--accent-yellow)]"/>
                            <span className="text-sm font-medium text-foreground">ไฟฟ้า</span>
                        </div>
                        <div className="flex items-center gap-3">
                            <div className="flex-1">
                                <p className="text-[10px] text-muted-foreground">ครั้งก่อน</p>
                                {room.isPrevElectricEditable ? (
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        placeholder="0"
                                        value={room.prevElectricInput}
                                        onChange={(event) => {
                                            if (normalizeDecimalInput(event.target.value)) onPrevElectricChange(event.target.value);
                                        }}
                                        disabled={disabled}
                                        className="h-8 border-[var(--accent-yellow)]/30 bg-white text-center font-mono focus:border-[var(--accent-yellow)] focus:ring-[var(--accent-yellow)]"
                                    />
                                ) : (
                                    <p className="font-mono text-sm font-medium text-muted-foreground">
                                        {formatReading(room.prevElectric)}
                                    </p>
                                )}
                            </div>
                            <div className="flex-1">
                                <p className="text-[10px] text-muted-foreground">ปัจจุบัน</p>
                                <Input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="0"
                                    value={room.currentElectric}
                                    onChange={(event) => {
                                        if (normalizeDecimalInput(event.target.value)) onElectricChange(event.target.value);
                                    }}
                                    disabled={disabled}
                                    className="h-8 border-[var(--accent-yellow)]/30 bg-white text-center font-mono focus:border-[var(--accent-yellow)] focus:ring-[var(--accent-yellow)]"
                                />
                            </div>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
