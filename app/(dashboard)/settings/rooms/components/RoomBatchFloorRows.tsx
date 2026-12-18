'use client'

import {ReactNode} from "react";
import {RoomFloorGroup} from "./roomBatchForm.shared";

interface RoomBatchFloorRowsProps {
    groups: RoomFloorGroup[];
    renderChip: (room: RoomFloorGroup["rooms"][number]) => ReactNode;
}

// แสดงห้องแยกบรรทัดต่อชั้น (ทุกอาคาร) — หัวแถวบอก "อาคาร X · ชั้น N" เพื่อให้การขึ้นบรรทัดใหม่มีความหมาย
// ใช้ร่วมกันทั้ง step สถานะและ step ราคา ส่วนหน้าตาของชิปแต่ละใบให้ step เจ้าของกำหนดผ่าน renderChip
export function RoomBatchFloorRows({groups, renderChip}: RoomBatchFloorRowsProps) {
    return (
        <div className="space-y-2">
            {groups.map((group) => (
                <div
                    key={`${group.buildingName}-${group.floorNumber}`}
                    role="group"
                    aria-label={`อาคาร ${group.buildingName} ชั้น ${group.floorNumber}`}
                    className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3"
                >
                    <span className="shrink-0 pt-1 text-xs font-medium text-muted-foreground sm:w-28">
                        {`อาคาร ${group.buildingName} · ชั้น ${group.floorNumber}`}
                    </span>
                    <div className="flex flex-wrap gap-2">
                        {group.rooms.map((room) => renderChip(room))}
                    </div>
                </div>
            ))}
        </div>
    );
}
