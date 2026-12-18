'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {useEffect, useMemo, useState} from "react";
import {Button} from "@/components/ui/button";
import {DoorOpen, Lock, Pencil, Plus, ReceiptText, Search, Trash2} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Input} from "@/components/ui/input";
import {useModal} from "@/hooks/useModal";
import FormDialog from "@/components/common/dialog/formDialog";
import DeleteDialog from "@/components/common/dialog/deleteDialog";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {
    RoomSubscriptionGroupCommand,
    RoomSubscriptionListItem
} from "@/server/billing/applications/dto/roomSubscription.dto";
import {
    roomSubscriptionListAction
} from "@/server/billing/infrastructure/actions/roomSubscriptionList.action";
import {
    roomSubscriptionGroupUpdateAction
} from "@/server/billing/infrastructure/actions/roomSubscriptionGroupUpdate.action";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import RoomSubscriptionForm from "@/components/room-subscription/form";
import {roomListAction} from "@/server/rooms/infrastructure/actions/roomList.action";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {Skeleton} from "@/components/ui/skeleton";
import {toast} from "sonner";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {formatGroupPrice} from "./groupPrice";

const VISIBLE_MEMBER_COUNT = 3;

interface RoomSubscriptionGroup {
    name: string;
    amount: number;
    isActive: boolean;
    isLocked: boolean;
    members: RoomSubscriptionListItem[];
}

function StatusBadge({status}: { status: boolean }) {
    const styles = status ? "bg-[var(--primary-light)] text-primary" : "bg-[var(--accent-yellow-light)] text-[var(--accent-yellow)]";
    const dotStyles = status ? "bg-primary" : "bg-[var(--accent-yellow)]";
    return (
        <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles}`}
        >
            <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${dotStyles}`}/>
            {status ? "เปิดใช้งาน" : "ปิดใช้งาน"}
        </span>
    );
}

function SubscriptionGroupCard({
                                    group,
                                    roomNameMap,
                                    onEdit,
                                    onDelete,
                                }: {
    group: RoomSubscriptionGroup,
    roomNameMap: Record<string, string>,
    onEdit: () => void,
    onDelete: () => void,
}) {
    return (
        <Card className="overflow-hidden">
            <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${group.isActive ? 'bg-[var(--primary-light)]' : 'bg-[var(--accent-yellow-light)]'}`}>
                            <ReceiptText
                                className={`h-5 w-5 ${group.isActive ? 'text-primary' : 'text-[var(--accent-yellow)]'}`}/>
                        </div>
                        <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground flex items-center gap-1.5">
                                {group.name}
                                {group.isLocked && <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500"/>}
                            </p>
                            <p className="truncate text-sm text-muted-foreground">
                                {group.members.length} ห้อง · {formatGroupPrice(group.members)}/เดือน
                            </p>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onEdit}>
                            <Pencil className="h-4 w-4"/>
                            <span className="sr-only">แก้ไข</span>
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            onClick={onDelete}
                            disabled={group.isLocked}
                        >
                            <Trash2 className="h-4 w-4"/>
                            <span className="sr-only">ลบ</span>
                        </Button>
                    </div>
                </div>
                <div className="mt-4 space-y-1 border-t border-border pt-3">
                    {group.members.slice(0, VISIBLE_MEMBER_COUNT).map((member) => (
                        <div key={member.id} className="flex items-center justify-between gap-2 text-sm">
                            <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                                <DoorOpen className="h-3.5 w-3.5 shrink-0"/>
                                <span className="truncate">ห้อง {roomNameMap[member.roomId] ?? "-"}</span>
                                {member.isLocked && <Lock className="h-3 w-3 shrink-0 text-amber-500"/>}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <span className="text-foreground">฿{member.amount.toLocaleString()}</span>
                                <StatusBadge status={member.isActive}/>
                            </div>
                        </div>
                    ))}
                    {group.members.length > VISIBLE_MEMBER_COUNT && (
                        <p className="pt-1 text-sm text-muted-foreground">
                            +{group.members.length - VISIBLE_MEMBER_COUNT} ห้อง
                        </p>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}

// mirror โครง SubscriptionGroupCard เป๊ะๆ (icon+ชื่อ+ปุ่มแก้ไข/ลบ แถวบน + รายชื่อห้องสมาชิก 3 แถวด้านล่าง)
// แทนที่ SettingsListSkeleton เดิม (โครงตาราง/mobile-card แบบ flat row) ซึ่งไม่ตรงกับหน้านี้แล้วหลังเปลี่ยนเป็น
// grouped-card grid — ดู docs/feature/billing/room-subscription-group-by-name.md
function SubscriptionGroupCardSkeleton() {
    return (
        <Card className="overflow-hidden">
            <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <Skeleton className="h-10 w-10 shrink-0 rounded-lg"/>
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-28"/>
                            <Skeleton className="h-3 w-24"/>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                        <Skeleton className="h-8 w-8 rounded-md"/>
                        <Skeleton className="h-8 w-8 rounded-md"/>
                    </div>
                </div>
                <div className="mt-4 space-y-2 border-t border-border pt-3">
                    {Array.from({length: 3}).map((_, i) => (
                        <div key={i} className="flex items-center justify-between gap-2">
                            <Skeleton className="h-3.5 w-20"/>
                            <div className="flex items-center gap-2">
                                <Skeleton className="h-3.5 w-10"/>
                                <Skeleton className="h-5 w-16 rounded-full"/>
                            </div>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}

function RoomSubscriptionPageSkeleton() {
    return (
        <>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                    <Skeleton className="h-7 w-48"/>
                    <Skeleton className="h-4 w-64"/>
                </div>
                <Skeleton className="h-10 w-full rounded-md sm:w-40"/>
            </div>
            <Card>
                <CardHeader className="pb-4">
                    <div className="space-y-4">
                        <Skeleton className="h-5 w-40"/>
                        <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                            <Skeleton className="h-10 w-full rounded-md"/>
                            <Skeleton className="h-10 w-full rounded-md"/>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {Array.from({length: 6}).map((_, i) => (
                            <SubscriptionGroupCardSkeleton key={i}/>
                        ))}
                    </div>
                    <div className="mt-4 border-t border-border pt-3">
                        <Skeleton className="h-4 w-32"/>
                    </div>
                </CardContent>
            </Card>
        </>
    );
}

export default function RoomSubscriptionPage() {
    useRequirePermission('view_setting');
    const defaultAddValues: Partial<RoomSubscriptionGroupCommand> = {
        name: "",
        amount: 0,
        isActive: true,
        roomIds: [],
    };
    const [searchQuery, setSearchQuery] = useState("");
    const [roomFilter, setRoomFilter] = useState("all");
    const [isFetch, setIsFetch] = useState(true);
    const [data, setData] = useState<RoomSubscriptionListItem[]>([]);
    const [rooms, setRooms] = useState<RoomCommand[]>([]);
    const [total, setTotal] = useState(0);
    const defaultDeleteValues: { name: string, id: string } = {name: "", id: ""};
    const [selectedValues, setSelectedValues] = useState<Partial<RoomSubscriptionGroupCommand>>(defaultAddValues);
    const [selectedIsLocked, setSelectedIsLocked] = useState(false);
    const [mode, setMode] = useState<"add" | "edit">("add");
    const [groupPendingDelete, setGroupPendingDelete] = useState<RoomSubscriptionGroup | null>(null);
    const [selectItemDelete, setSelectedItemDelete] = useState<{ name: string, id: string }>(defaultDeleteValues);
    const [isDeleting, setIsDeleting] = useState(false);
    const {isOpen, toggle} = useModal();
    const {isOpen: isOpenDeleteModal, toggle: toggleDeleteModal} = useModal();

    const roomNameMap = useMemo(() => {
        return rooms.reduce<Record<string, string>>((acc, room) => {
            if (room.id) acc[room.id] = room.name;
            return acc;
        }, {});
    }, [rooms]);

    const filteredData = useMemo(() => {
        const keyword = searchQuery.trim().toLowerCase();
        return data.filter((item) => {
            const roomName = roomNameMap[item.roomId]?.toLowerCase() ?? "";
            const matchesSearch = keyword.length === 0
                || item.name.toLowerCase().includes(keyword)
                || roomName.includes(keyword);
            const matchesRoom = roomFilter === "all" || item.roomId === roomFilter;
            return matchesSearch && matchesRoom;
        });
    }, [data, roomFilter, roomNameMap, searchQuery]);

    // จัดกลุ่มตามชื่อรายการ — 1 กลุ่ม = 1 รายการที่อาจครอบคลุมหลายห้อง (fan-out create/group-edit) ดู
    // docs/feature/billing/room-subscription-group-by-name.md ข้อ Rule 1
    const groups = useMemo<RoomSubscriptionGroup[]>(() => {
        const map = new Map<string, RoomSubscriptionListItem[]>();
        for (const item of filteredData) {
            const members = map.get(item.name) ?? [];
            members.push(item);
            map.set(item.name, members);
        }
        return Array.from(map.entries()).map(([name, members]) => ({
            name,
            amount: members[0]?.amount ?? 0,
            isActive: members.some((member) => member.isActive),
            isLocked: members.some((member) => member.isLocked),
            members,
        }));
    }, [filteredData]);

    const handleOpenAddItem = () => {
        setSelectedValues(defaultAddValues);
        setSelectedIsLocked(false);
        setMode("add");
        toggle();
    };
    const handleOpenEditItem = (group: RoomSubscriptionGroup) => {
        setSelectedValues({
            originalName: group.name,
            name: group.name,
            amount: group.amount,
            isActive: group.members[0]?.isActive ?? true,
            roomIds: group.members.map((member) => member.roomId),
        });
        setSelectedIsLocked(group.isLocked);
        setMode("edit");
        toggle();
    };
    const handleSuccess = () => {
        setIsFetch(true);
        toggle();
    };
    const handleDeleteDialogOpen = (group: RoomSubscriptionGroup) => {
        setGroupPendingDelete(group);
        setSelectedItemDelete({name: group.name, id: group.name});
        toggleDeleteModal();
    };
    const handleDeleteGroup = async () => {
        if (!groupPendingDelete) return;
        try {
            setIsDeleting(true);
            // reuse group-update ด้วย roomIds ว่าง = ลบสมาชิกทุกห้องในกลุ่มพร้อมกัน (ดู
            // docs/feature/billing/room-subscription-group-by-name.md ส่วนเสริม "ปุ่มลบทั้งกลุ่มแบบ explicit")
            await roomSubscriptionGroupUpdateAction({
                originalName: groupPendingDelete.name,
                name: groupPendingDelete.name,
                amount: groupPendingDelete.amount,
                isActive: groupPendingDelete.isActive,
                roomIds: [],
            });
            setIsFetch(true);
            toast.success(t(MessageKeyMap.success.delete));
            void warnIfDraftBill();
        } catch {
            toast.error(t(MessageKeyMap.error.cannotDelete));
        } finally {
            setIsDeleting(false);
            setGroupPendingDelete(null);
            setSelectedItemDelete(defaultDeleteValues);
        }
    };

    useEffect(() => {
        async function fetchData() {
            const [subscriptionRes, roomRes] = await Promise.all([
                roomSubscriptionListAction({skip: 0, take: 1000}),
                roomListAction({skip: 0, take: 1000}),
            ]);
            if (!isResponseError(subscriptionRes)) {
                setData(subscriptionRes.data);
                setTotal(subscriptionRes.total);
            }
            if (!isResponseError(roomRes)) {
                setRooms(roomRes.data);
            }
            setIsFetch(false);
        }

        if (isFetch) fetchData();
    }, [isFetch]);

    if (isFetch) {
        return <RoomSubscriptionPageSkeleton/>
    }

    return (
        <>
                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h1 className="text-2xl font-bold text-foreground md:text-3xl">การจัดการค่าบริการเสริมรายเดือน</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                บริการหรือรายการเสริมที่เรียกเก็บทุกรอบบิลต่อเนื่องจนกว่าห้องจะยกเลิก เช่น ค่าที่จอดรถ
                                หรือค่าเช่าเราเตอร์ Wi-Fi — เลือกได้หลายห้องพร้อมกัน
                            </p>
                        </div>
                        <Button
                            onClick={handleOpenAddItem}
                            className="w-full bg-primary text-white hover:bg-[var(--primary-hover)] sm:w-auto"
                        >
                            <Plus className="mr-2 h-4 w-4"/>
                            เพิ่มรายการใหม่
                        </Button>
                    </div>

                    <Card>
                        <CardHeader className="pb-4">
                            <div className="flex flex-col gap-4">
                                <CardTitle className="text-lg font-semibold">รายการค่าบริการเสริมรายเดือน</CardTitle>
                                <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                                    <div className="relative">
                                        <Search
                                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                        <Input
                                            placeholder="ค้นหารายการหรือหมายเลขห้อง..."
                                            className="w-full pl-9"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                        />
                                    </div>
                                    <Select value={roomFilter} onValueChange={setRoomFilter}>
                                        <SelectTrigger className="w-full">
                                            <SelectValue placeholder="ทุกห้อง"/>
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">ทุกห้อง</SelectItem>
                                            {rooms.map((room) => (
                                                <SelectItem key={room.id} value={room.id as string}>
                                                    ห้อง {room.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent>
                            {groups.length === 0 ? (
                                <div className="rounded-lg border border-dashed p-8 text-center">
                                    <p className="text-sm text-muted-foreground">ไม่พบข้อมูล</p>
                                </div>
                            ) : (
                                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    {groups.map((group) => (
                                        <SubscriptionGroupCard
                                            key={group.name}
                                            group={group}
                                            roomNameMap={roomNameMap}
                                            onEdit={() => handleOpenEditItem(group)}
                                            onDelete={() => handleDeleteDialogOpen(group)}
                                        />
                                    ))}
                                </div>
                            )}
                            <div className="mt-4 border-t border-border pt-3">
                                <p className="text-sm text-muted-foreground">
                                    แสดง {filteredData.length} จาก {total} รายการ ({groups.length} กลุ่ม)
                                </p>
                            </div>
                        </CardContent>
                    </Card>
            <FormDialog
                open={isOpen}
                onOpenChange={toggle}
                mode={mode}
                title={{add: "เพิ่มค่าบริการเสริมรายเดือน", edit: "แก้ไขค่าบริการเสริมรายเดือน"}}
                description={{
                    add: "บริการหรือรายการเสริมที่เรียกเก็บทุกรอบบิลต่อเนื่องจนกว่าห้องจะยกเลิก เช่น ค่าเช่าเราเตอร์ Wi-Fi 150 บาท/เดือน — เลือกได้หลายห้องพร้อมกัน",
                    edit: "แก้ไขรายการค่าบริการเสริมรายเดือนนี้ทั้งกลุ่ม — เปลี่ยนราคา/สถานะ หรือปรับห้องสมาชิกได้",
                }}
            >
                <RoomSubscriptionForm
                    onSuccess={handleSuccess}
                    mode={mode}
                    defaultValues={selectedValues}
                    rooms={rooms}
                    isLocked={selectedIsLocked}
                />
            </FormDialog>
            <DeleteDialog
                open={isOpenDeleteModal}
                onOpenChange={toggleDeleteModal}
                onConfirm={handleDeleteGroup}
                isDeleting={isDeleting}
                item={selectItemDelete}
            />
        </>
    )
}
