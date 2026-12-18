'use client'

import {useMemo} from "react";
import {UseFormReturn} from "react-hook-form";
import {CheckCheck, X, Users} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {cn} from "@/server/share/libs/helper";
import {GeneratedRoomName} from "@/server/rooms/domain/services/roomBatchGenerate.service";
import {groupRoomsByFloor, RoomBatchFormValues} from "./roomBatchForm.shared";
import {RoomBatchFloorRows} from "./RoomBatchFloorRows";

interface RoomBatchStatusStepProps {
    form: UseFormReturn<RoomBatchFormValues>;
    allGeneratedRooms: GeneratedRoomName[];
    occupiedRoomNumbers: string[];
}

export function RoomBatchStatusStep({form, allGeneratedRooms, occupiedRoomNumbers}: RoomBatchStatusStepProps) {
    // สถานะห้องพักเป็น binary complement (ว่าง/มีผู้เช่าแล้ว) ต่างจากเรทราคาที่เป็น N เรทแบบเปิด — เก็บแค่
    // "รายชื่อห้องที่มีผู้เช่าแล้ว" พอ ห้องที่เหลือทั้งหมดคือว่างโดยอัตโนมัติ ไม่ต้องมี array คู่ที่อาจขัดแย้งกันเอง
    const occupiedRoomSet = useMemo(() => new Set(occupiedRoomNumbers), [occupiedRoomNumbers]);
    const groups = useMemo(() => groupRoomsByFloor(allGeneratedRooms), [allGeneratedRooms]);
    const occupiedCount = allGeneratedRooms.filter((room) => occupiedRoomSet.has(room.name)).length;
    const vacantCount = allGeneratedRooms.length - occupiedCount;

    // ห้องหนึ่งอยู่ได้แค่กลุ่มเดียว (ว่าง หรือ มีผู้เช่าแล้ว) — คลิกชิปแค่สลับ (toggle) สมาชิกภาพใน
    // occupiedRoomNumbers เพราะกลุ่มตรงข้ามเป็น complement
    const handleToggleRoomStatus = (roomName: string) => {
        const current = form.getValues("occupiedRoomNumbers");
        const isOccupied = current.includes(roomName);
        form.setValue(
            "occupiedRoomNumbers",
            isOccupied ? current.filter((n) => n !== roomName) : [...current, roomName],
            {shouldValidate: true},
        );
    };

    const handleSelectAllOccupied = () => {
        form.setValue("occupiedRoomNumbers", allGeneratedRooms.map((room) => room.name), {shouldValidate: true});
    };

    const handleClearOccupied = () => {
        form.setValue("occupiedRoomNumbers", [], {shouldValidate: true});
    };

    return (
        <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <Users className="h-5 w-5"/>
                </span>
                <CardTitle>สถานะห้องพัก</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
                {allGeneratedRooms.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                        ยังไม่มีห้องพักให้เลือก — กลับไปกำหนดอาคารและจำนวนชั้นในขั้นตอนสร้างห้องก่อน
                    </p>
                ) : (
                    <div className="space-y-4 rounded-lg border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium">
                                <span>ว่าง ({vacantCount} ห้อง)</span>
                                <span className="text-amber-600 dark:text-amber-400">มีผู้เช่าแล้ว ({occupiedCount} ห้อง)</span>
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 gap-1.5 border-primary/30 bg-primary/5 px-2 text-xs text-primary hover:bg-primary/10 hover:text-primary"
                                    onClick={handleSelectAllOccupied}
                                    aria-label="เลือกทั้งหมด สถานะมีผู้เช่าแล้ว"
                                    disabled={vacantCount === 0}
                                >
                                    <CheckCheck className="h-3.5 w-3.5"/>
                                    เลือกทั้งหมด
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 gap-1.5 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    onClick={handleClearOccupied}
                                    aria-label="ล้างที่เลือก สถานะมีผู้เช่าแล้ว"
                                    disabled={occupiedCount === 0}
                                >
                                    <X className="h-3.5 w-3.5"/>
                                    ล้างที่เลือก
                                </Button>
                            </div>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            ห้องทุกห้องเริ่มต้นเป็นว่าง — กดที่เลขห้องเพื่อสลับเป็นมีผู้เช่าแล้ว (สีเหลือง)
                        </p>
                        <RoomBatchFloorRows
                            groups={groups}
                            renderChip={(room) => {
                                const isOccupied = occupiedRoomSet.has(room.name);
                                return (
                                    <button
                                        key={room.name}
                                        type="button"
                                        onClick={() => handleToggleRoomStatus(room.name)}
                                        aria-label={`ห้อง ${room.name}`}
                                        aria-pressed={isOccupied}
                                        title={isOccupied ? "มีผู้เช่าแล้ว — กดเพื่อเปลี่ยนเป็นว่าง" : "ว่าง — กดเพื่อเปลี่ยนเป็นมีผู้เช่าแล้ว"}
                                        className={cn(
                                            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-all",
                                            isOccupied
                                                ? "border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600"
                                                : "border-input bg-background text-foreground hover:border-amber-500/40 hover:bg-muted",
                                        )}
                                    >
                                        {room.name}
                                    </button>
                                );
                            }}
                        />
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
