'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {useEffect, useMemo, useState} from "react";
import {Lock, MoreHorizontal, Pencil, Plus, Receipt, Search, Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {Input} from "@/components/ui/input";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {SpecialChargeListItem} from "@/server/billing/applications/dto/specialCharge.dto";
import {specialChargeListAction} from "@/server/billing/infrastructure/actions/specialChargeList.action";
import {roomListAction} from "@/server/rooms/infrastructure/actions/roomList.action";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {useModal} from "@/hooks/useModal";
import FormDialog from "@/components/common/dialog/formDialog";
import SpecialChargeForm from "@/components/special-charge/form";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import DeleteDialog from "@/components/common/dialog/deleteDialog";
import {toast} from "sonner";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {specialChargeDeleteAction} from "@/server/billing/infrastructure/actions/specialChargeDelete.action";
import {SettingsListSkeleton} from "@/components/dashboard/settings-list-skeleton";

function IsPaidBadge({isPaid}: { isPaid: boolean }) {
    const styles = isPaid
        ? "bg-[var(--primary-light)] text-primary"
        : "bg-[var(--accent-yellow-light)] text-[var(--accent-yellow)]";
    const dotStyles = isPaid ? "bg-primary" : "bg-[var(--accent-yellow)]";
    return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles}`}>
            <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${dotStyles}`}/>
            {isPaid ? "ชำระแล้ว" : "ยังไม่ชำระ"}
        </span>
    );
}

function SpecialChargeCard({
                               item,
                               roomName,
                               onEdit,
                               onDelete,
                           }: {
    item: SpecialChargeListItem;
    roomName: string;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <Card className="overflow-hidden">
            <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${item.isPaid ? 'bg-[var(--primary-light)]' : 'bg-[var(--accent-yellow-light)]'}`}>
                            <Receipt
                                className={`h-5 w-5 ${item.isPaid ? 'text-primary' : 'text-[var(--accent-yellow)]'}`}/>
                        </div>
                        <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground flex items-center gap-1.5">
                                {item.description}
                                {item.isLocked && <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500"/>}
                            </p>
                            <p className="truncate text-sm text-muted-foreground">ห้อง {roomName}</p>
                        </div>
                    </div>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                                <MoreHorizontal className="h-4 w-4"/>
                                <span className="sr-only">Open menu</span>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={onEdit}>
                                <Pencil className="mr-2 h-4 w-4"/>
                                แก้ไข
                            </DropdownMenuItem>
                            <DropdownMenuSeparator/>
                            <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={onDelete}
                                disabled={item.isLocked}
                            >
                                <Trash2 className="mr-2 h-4 w-4"/>
                                ลบ
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                    <div>
                        <p className="text-lg font-bold text-foreground">฿{item.amount.toLocaleString()}</p>
                        {item.occurredAt && (
                            <p className="text-xs text-muted-foreground">
                                {new Date(item.occurredAt).toLocaleDateString('th-TH')}
                            </p>
                        )}
                    </div>
                    <IsPaidBadge isPaid={item.isPaid}/>
                </div>
            </CardContent>
        </Card>
    );
}

export default function SpecialChargePage() {
    useRequirePermission('view_setting');
    const defaultValues: SpecialChargeListItem = {
        roomId: "",
        description: "",
        amount: 0,
        isPaid: false,
        isLocked: false,
    };
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [isFetch, setIsFetch] = useState(true);
    const [data, setData] = useState<SpecialChargeListItem[]>([]);
    const [rooms, setRooms] = useState<RoomCommand[]>([]);
    const [total, setTotal] = useState(0);
    const defaultDeleteValues: { name: string, id: string } = {name: "", id: ""};
    const [selectedItem, setSelectedItem] = useState<SpecialChargeListItem>(defaultValues);
    const [selectItemDelete, setSelectedItemDelete] = useState<{ name: string, id: string }>(defaultDeleteValues);
    const [mode, setMode] = useState<"add" | "edit">("add");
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
            const matchesSearch =
                keyword.length === 0
                || item.description.toLowerCase().includes(keyword)
                || roomName.includes(keyword);
            const matchesStatus =
                statusFilter === "all"
                || (statusFilter === "paid" && item.isPaid)
                || (statusFilter === "unpaid" && !item.isPaid);
            return matchesSearch && matchesStatus;
        });
    }, [data, roomNameMap, searchQuery, statusFilter]);

    const handleOpenAddItem = () => {
        setSelectedItem(defaultValues);
        setMode("add");
        toggle();
    };
    const handleOpenEditItem = (item: SpecialChargeListItem) => {
        setSelectedItem(item);
        setMode("edit");
        toggle();
    };
    const handleSuccess = () => {
        setIsFetch(true);
        toggle();
    };
    const handleDeleteDialogOpen = (item: { name: string, id: string }) => {
        setSelectedItemDelete(item);
        toggleDeleteModal();
    };
    const handleDelete = async () => {
        try {
            setIsDeleting(true);
            const response = await specialChargeDeleteAction(selectItemDelete.id);
            if (isResponseError(response)) {
                toast.error(t(response.message));
            } else {
                setIsFetch(true);
                toast.success(t(MessageKeyMap.success.delete));
                void warnIfDraftBill();
            }
        } catch {
            toast.error(t(MessageKeyMap.error.cannotDelete));
        } finally {
            setIsDeleting(false);
            setSelectedItemDelete(defaultDeleteValues);
        }
    };

    useEffect(() => {
        async function fetchData() {
            const [chargeRes, roomRes] = await Promise.all([
                specialChargeListAction({skip: 0, take: 1000}),
                roomListAction({skip: 0, take: 1000}),
            ]);
            if (!isResponseError(chargeRes)) {
                setData(chargeRes.data);
                setTotal(chargeRes.total);
            }
            if (!isResponseError(roomRes)) {
                setRooms(roomRes.data);
            }
            setIsFetch(false);
        }

        if (isFetch) fetchData();
    }, [isFetch]);

    if (isFetch) {
        return <SettingsListSkeleton columns={6} filterFields={2}/>
    }

    return (
        <>
                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h1 className="text-2xl font-bold text-foreground md:text-3xl">การจัดการค่าใช้จ่ายพิเศษ</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                ค่าใช้จ่ายเบ็ดเตล็ดที่เรียกเก็บเฉพาะรอบบิลใดรอบบิลหนึ่งเท่านั้น เช่น ค่าปรับ ค่าติดตั้ง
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
                                <CardTitle className="text-lg font-semibold">รายการค่าใช้จ่ายพิเศษ</CardTitle>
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
                                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                                        <SelectTrigger className="w-full">
                                            <SelectValue placeholder="ทุกสถานะ"/>
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">ทุกสถานะ</SelectItem>
                                            <SelectItem value="paid">ชำระแล้ว</SelectItem>
                                            <SelectItem value="unpaid">ยังไม่ชำระ</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div className="grid gap-3 p-4 sm:hidden">
                                {filteredData.length === 0 ? (
                                    <div className="rounded-lg border border-dashed p-8 text-center">
                                        <p className="text-sm text-muted-foreground">ไม่พบข้อมูล</p>
                                    </div>
                                ) : (
                                    filteredData.map((item) => (
                                        <SpecialChargeCard
                                            key={item.id}
                                            item={item}
                                            roomName={roomNameMap[item.roomId] ?? "-"}
                                            onEdit={() => handleOpenEditItem(item)}
                                            onDelete={() => handleDeleteDialogOpen({
                                                name: item.description,
                                                id: item.id as string,
                                            })}
                                        />
                                    ))
                                )}
                            </div>
                            <div className="hidden overflow-x-auto sm:block">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-muted/50 hover:bg-muted/50">
                                            <TableHead className="font-semibold">รายการ</TableHead>
                                            <TableHead className="font-semibold">ห้อง</TableHead>
                                            <TableHead className="font-semibold">จำนวนเงิน</TableHead>
                                            <TableHead className="font-semibold">วันที่เกิดรายการ</TableHead>
                                            <TableHead className="font-semibold">สถานะ</TableHead>
                                            <TableHead className="text-right font-semibold">&nbsp;</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredData.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={6} className="h-24 text-center">
                                                    <p className="text-muted-foreground">ไม่พบข้อมูล</p>
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            filteredData.map((item) => (
                                                <TableRow key={item.id} className="hover:bg-muted/30">
                                                    <TableCell className="font-medium">
                                                        <div className="flex items-center gap-2">
                                                            <div
                                                                className={`flex h-8 w-8 items-center justify-center rounded-lg ${item.isPaid ? 'bg-[var(--primary-light)]' : 'bg-[var(--accent-yellow-light)]'}`}>
                                                                <Receipt
                                                                    className={`h-4 w-4 ${item.isPaid ? 'text-primary' : 'text-[var(--accent-yellow)]'}`}/>
                                                            </div>
                                                            {item.description}
                                                            {item.isLocked && (
                                                                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500"/>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-muted-foreground">
                                                        ห้อง {roomNameMap[item.roomId] ?? "-"}
                                                    </TableCell>
                                                    <TableCell>
                                                        <span className="font-medium text-foreground">
                                                            ฿{item.amount.toLocaleString()}
                                                        </span>
                                                    </TableCell>
                                                    <TableCell className="text-muted-foreground">
                                                        {item.occurredAt
                                                            ? new Date(item.occurredAt).toLocaleDateString('th-TH')
                                                            : "-"}
                                                    </TableCell>
                                                    <TableCell>
                                                        <IsPaidBadge isPaid={item.isPaid}/>
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <DropdownMenu>
                                                            <DropdownMenuTrigger asChild>
                                                                <Button variant="ghost" size="icon"
                                                                        className="h-8 w-8">
                                                                    <MoreHorizontal className="h-4 w-4"/>
                                                                    <span className="sr-only">Open menu</span>
                                                                </Button>
                                                            </DropdownMenuTrigger>
                                                            <DropdownMenuContent align="end">
                                                                <DropdownMenuItem
                                                                    onClick={() => handleOpenEditItem(item)}
                                                                >
                                                                    <Pencil className="mr-2 h-4 w-4"/>
                                                                    แก้ไข
                                                                </DropdownMenuItem>
                                                                <DropdownMenuSeparator/>
                                                                <DropdownMenuItem
                                                                    className="text-destructive focus:text-destructive"
                                                                    disabled={item.isLocked}
                                                                    onClick={() => handleDeleteDialogOpen({
                                                                        name: item.description,
                                                                        id: item.id as string,
                                                                    })}
                                                                >
                                                                    <Trash2 className="mr-2 h-4 w-4"/>
                                                                    ลบ
                                                                </DropdownMenuItem>
                                                            </DropdownMenuContent>
                                                        </DropdownMenu>
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                            <div className="flex items-center justify-between border-t border-border px-4 py-3">
                                <p className="text-sm text-muted-foreground">
                                    แสดง {filteredData.length} จาก {total} รายการ
                                </p>
                            </div>
                        </CardContent>
                    </Card>
            <FormDialog
                open={isOpen}
                onOpenChange={toggle}
                mode={mode}
                title={{add: "เพิ่มค่าใช้จ่ายพิเศษ", edit: "แก้ไขค่าใช้จ่ายพิเศษ"}}
                description={{
                    add: "ค่าใช้จ่ายเบ็ดเตล็ดที่เรียกเก็บเฉพาะรอบบิลนี้เท่านั้น เช่น ค่าซ่อมลูกบิดประตู 300 บาท (เรียกเก็บเฉพาะเดือนนี้)",
                    edit: "แก้ไขค่าใช้จ่ายพิเศษนี้ — เรียกเก็บเฉพาะรอบบิลใดรอบบิลหนึ่งเท่านั้น",
                }}
            >
                <SpecialChargeForm
                    onSuccess={handleSuccess}
                    mode={mode}
                    defaultValues={selectedItem}
                    rooms={rooms}
                    isLocked={selectedItem.isLocked}
                />
            </FormDialog>
            <DeleteDialog
                open={isOpenDeleteModal}
                onOpenChange={toggleDeleteModal}
                onConfirm={handleDelete}
                isDeleting={isDeleting}
                item={selectItemDelete}
            />
        </>
    )
}
