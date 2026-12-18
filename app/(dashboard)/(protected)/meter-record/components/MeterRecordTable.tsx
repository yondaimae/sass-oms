'use client'

import {Droplets, Zap} from "lucide-react";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {Badge} from "@/components/ui/badge";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {formatReading, MeterFieldName, MeterTypeFilter, monthOptions, RoomMeterData} from "./meterRecord.types";

interface MeterRecordTableProps {
    rooms: RoomMeterData[];
    typeFilter: MeterTypeFilter;
    cycleMonth: number;
    cycleYear: number;
    isInputDisabled: (roomId: string) => boolean;
    onFieldChange: (roomId: string, field: MeterFieldName, value: string) => void;
}

export function MeterRecordTable({rooms, typeFilter, cycleMonth, cycleYear, isInputDisabled, onFieldChange}: MeterRecordTableProps) {
    const showWater = typeFilter === "all" || typeFilter === "WATER";
    const showElectric = typeFilter === "all" || typeFilter === "ELECTRIC";

    return (
        <Card className="hidden sm:block">
            <CardHeader className="pb-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <CardTitle>รายการกรอกเลขมิเตอร์</CardTitle>
                        <CardDescription>
                            รอบ {monthOptions.find((m) => m.value === cycleMonth)?.label} {cycleYear}
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-4 text-sm">
                        {showWater && (
                            <div className="flex items-center gap-1.5">
                                <Droplets className="h-4 w-4 text-[var(--accent-teal)]"/>
                                <span className="text-muted-foreground">น้ำ</span>
                            </div>
                        )}
                        {showElectric && (
                            <div className="flex items-center gap-1.5">
                                <Zap className="h-4 w-4 text-[var(--accent-yellow)]"/>
                                <span className="text-muted-foreground">ไฟฟ้า</span>
                            </div>
                        )}
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="w-28">ห้อง</TableHead>
                                {showWater && (
                                    <>
                                        <TableHead className="text-center">
                                            <div className="flex items-center justify-center gap-1.5">
                                                <Droplets className="h-4 w-4 text-[var(--accent-teal)]"/>
                                                <span>น้ำครั้งก่อน</span>
                                            </div>
                                        </TableHead>
                                        <TableHead className="text-center">
                                            <div className="flex items-center justify-center gap-1.5">
                                                <Droplets className="h-4 w-4 text-[var(--accent-teal)]"/>
                                                <span>น้ำปัจจุบัน</span>
                                            </div>
                                        </TableHead>
                                    </>
                                )}
                                {showElectric && (
                                    <>
                                        <TableHead className="text-center">
                                            <div className="flex items-center justify-center gap-1.5">
                                                <Zap className="h-4 w-4 text-[var(--accent-yellow)]"/>
                                                <span>ไฟครั้งก่อน</span>
                                            </div>
                                        </TableHead>
                                        <TableHead className="text-center">
                                            <div className="flex items-center justify-center gap-1.5">
                                                <Zap className="h-4 w-4 text-[var(--accent-yellow)]"/>
                                                <span>ไฟปัจจุบัน</span>
                                            </div>
                                        </TableHead>
                                    </>
                                )}
                                <TableHead className="w-24 text-center">สถานะ</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rooms.length === 0 ? (
                                <TableRow>
                                    <TableCell
                                        colSpan={(showWater ? 2 : 0) + (showElectric ? 2 : 0) + 2}
                                        className="h-24 text-center"
                                    >
                                        <p className="text-muted-foreground">ไม่พบข้อมูลห้องตามตัวกรอง</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                rooms.map((room) => {
                                    const rowDisabled = isInputDisabled(room.id);
                                    const isComplete = (!showWater || room.currentWater !== "")
                                        && (!showElectric || room.currentElectric !== "");
                                    return (
                                        <TableRow key={room.id} className="group">
                                            <TableCell>
                                                <div className="flex items-center gap-1.5">
                                                    <span className="font-semibold text-foreground">
                                                        {room.roomNumber}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            {showWater && (
                                                <>
                                                    <TableCell className="text-center">
                                                        {room.isPrevWaterEditable ? (
                                                            <Input
                                                                type="text"
                                                                inputMode="decimal"
                                                                placeholder="0"
                                                                value={room.prevWaterInput}
                                                                onChange={(event) => onFieldChange(room.id, "prevWaterInput", event.target.value)}
                                                                disabled={rowDisabled}
                                                                className="mx-auto h-9 w-20 text-center font-mono lg:w-24"
                                                            />
                                                        ) : (
                                                            <span className="font-mono text-sm text-muted-foreground">
                                                                {formatReading(room.prevWater)}
                                                            </span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        <Input
                                                            type="text"
                                                            inputMode="decimal"
                                                            placeholder="0"
                                                            value={room.currentWater}
                                                            onChange={(event) => onFieldChange(room.id, "currentWater", event.target.value)}
                                                            disabled={rowDisabled}
                                                            className="mx-auto h-9 w-20 text-center font-mono lg:w-24"
                                                        />
                                                    </TableCell>
                                                </>
                                            )}
                                            {showElectric && (
                                                <>
                                                    <TableCell className="text-center">
                                                        {room.isPrevElectricEditable ? (
                                                            <Input
                                                                type="text"
                                                                inputMode="decimal"
                                                                placeholder="0"
                                                                value={room.prevElectricInput}
                                                                onChange={(event) => onFieldChange(room.id, "prevElectricInput", event.target.value)}
                                                                disabled={rowDisabled}
                                                                className="mx-auto h-9 w-20 text-center font-mono lg:w-24"
                                                            />
                                                        ) : (
                                                            <span className="font-mono text-sm text-muted-foreground">
                                                                {formatReading(room.prevElectric)}
                                                            </span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        <Input
                                                            type="text"
                                                            inputMode="decimal"
                                                            placeholder="0"
                                                            value={room.currentElectric}
                                                            onChange={(event) => onFieldChange(room.id, "currentElectric", event.target.value)}
                                                            disabled={rowDisabled}
                                                            className="mx-auto h-9 w-20 text-center font-mono lg:w-24"
                                                        />
                                                    </TableCell>
                                                </>
                                            )}
                                            <TableCell className="text-center">
                                                {isComplete ? (
                                                    <Badge className="bg-primary/10 text-primary hover:bg-primary/20">
                                                        ครบแล้ว
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="secondary" className="text-muted-foreground">
                                                        รอกรอก
                                                    </Badge>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
        </Card>
    );
}
