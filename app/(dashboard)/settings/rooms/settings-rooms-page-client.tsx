'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission";

import {useRouter} from "next/navigation";
import RoomBatchCreateForm from "@/app/(dashboard)/settings/rooms/components/RoomBatchCreateForm";

export function SettingsRoomsPageClient() {
    useRequirePermission('view_setting');
    const router = useRouter();

    return (
        <div>
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-foreground">สร้างห้องพัก</h1>
                <p className="mt-1 text-muted-foreground">
                    สร้างห้องพักตามอาคาร ชั้น และกำหนดราคาห้องพักได้ในขั้นตอนเดียว
                </p>
            </div>
            {/* refresh → page.tsx เห็นว่ามีห้องแล้ว → redirect ไป /rooms */}
            <RoomBatchCreateForm onSuccess={() => router.refresh()}/>
        </div>
    );
}
