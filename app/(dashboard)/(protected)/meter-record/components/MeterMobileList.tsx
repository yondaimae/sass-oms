'use client'

import {Card, CardContent} from "@/components/ui/card";
import {MeterCard} from "./MeterCard";
import {MeterFieldName, MeterTypeFilter, RoomMeterData} from "./meterRecord.types";

interface MeterMobileListProps {
    rooms: RoomMeterData[];
    typeFilter: MeterTypeFilter;
    isInputDisabled: (roomId: string) => boolean;
    onFieldChange: (roomId: string, field: MeterFieldName, value: string) => void;
}

export function MeterMobileList({rooms, typeFilter, isInputDisabled, onFieldChange}: MeterMobileListProps) {
    if (rooms.length === 0) {
        return (
            <div className="mb-6 grid gap-4 sm:hidden">
                <Card>
                    <CardContent className="p-8 text-center text-sm text-muted-foreground">
                        ไม่พบข้อมูลห้องตามตัวกรอง
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="mb-6 grid gap-4 sm:hidden">
            {rooms.map((room) => (
                <MeterCard
                    key={room.id}
                    room={room}
                    typeFilter={typeFilter}
                    disabled={isInputDisabled(room.id)}
                    onWaterChange={(value) => onFieldChange(room.id, "currentWater", value)}
                    onElectricChange={(value) => onFieldChange(room.id, "currentElectric", value)}
                    onPrevWaterChange={(value) => onFieldChange(room.id, "prevWaterInput", value)}
                    onPrevElectricChange={(value) => onFieldChange(room.id, "prevElectricInput", value)}
                />
            ))}
        </div>
    );
}
