"use client"

import {useEffect, useMemo, useState} from "react"
import {Building, DoorOpen, Filter, MoreHorizontal, Pencil, Plus, Search, Trash2,} from "lucide-react"
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue,} from "@/components/ui/select"
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow,} from "@/components/ui/table"
import RoomForm from "@/components/rooms/form";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";
import {useRequirePermission} from "@/hooks/useRequirePermission";
import {roomListAction} from "@/server/rooms/infrastructure/actions/roomList.action";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {RoomStatus} from "@/server/rooms/domain/entities/room.entity";
import {roomDeleteAction} from "@/server/rooms/infrastructure/actions/roomDelete.action";
import {MessageKeyMap} from "@/messages";
import {toast} from "sonner";
import {t} from "i18next";
import {RoomsPageSkeleton} from "./components/RoomsPageSkeleton";

const statusLabel: Record<RoomStatus, string> = {
    OCCUPIED: "มีผู้เช่า",
    VACANT: "ว่าง",
}

function StatusBadge({status}: { status: RoomStatus }) {
    const styles = {
        OCCUPIED: "bg-[var(--primary-light)] text-primary",
        VACANT: "bg-[var(--accent-yellow-light)] text-[var(--accent-yellow)]",
        // Maintenance: "bg-[var(--accent-pink-light)] text-[var(--accent-pink)]",
    }

    const dotStyles = {
        OCCUPIED: "bg-primary",
        VACANT: "bg-[var(--accent-yellow)]",
        // Maintenance: "bg-[var(--accent-pink)]",
    }

    return (
        <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}
        >
      <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${dotStyles[status]}`}/>
            {statusLabel[status]}
    </span>
    )
}

interface RoomDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    room: RoomCommand
    mode: "add" | "edit"
    onSuccess: () => void
}

function RoomDialog({open, onOpenChange, room, mode, onSuccess}: RoomDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl sm:w-full">
                <DialogHeader>
                    <DialogTitle>
                        {mode === "add" ? "เพิ่มห้องใหม่" : "แก้ไขข้อมูลห้อง"}
                    </DialogTitle>
                    <DialogDescription>
                        {mode === "add"
                            ? "กรอกข้อมูลห้องใหม่"
                            : "แก้ไขข้อมูลห้อง"}
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-4 py-4">
                    <RoomForm onSuccess={onSuccess} defaultValues={room} mode={mode}/>
                </div>
            </DialogContent>
        </Dialog>
    )
}

interface DeleteDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    room: RoomCommand | null
    onConfirm: () => void
    isDeleting: boolean
}

function DeleteDialog({open, onOpenChange, room, onConfirm, isDeleting}: DeleteDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl sm:w-full">
                <DialogHeader>
                    <DialogTitle>ลบห้องพัก</DialogTitle>
                    <DialogDescription>
                        คุณแน่ใจหรือไม่ว่าต้องการลบห้อง {room?.name}? การดำเนินการนี้ไม่สามารถย้อนกลับได้
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className="flex-col gap-2 sm:flex-row">
                    <Button variant="outline" onClick={() => onOpenChange(false)} className="w-full sm:w-auto"
                            disabled={isDeleting}>
                        ยกเลิก
                    </Button>
                    <Button
                        variant="destructive"
                        className="w-full sm:w-auto"
                        onClick={onConfirm}
                        disabled={isDeleting}
                    >
                        {isDeleting ? 'กำลังลบ...' : 'ลบ'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

// Mobile card view for rooms
function RoomCard({
                      room,
                      onEdit,
                      onDelete,
                      canEdit,
                      canDelete,
                  }: {
    room: RoomCommand
    onEdit: () => void
    onDelete: () => void
    canEdit: boolean
    canDelete: boolean
}) {
    const canManage = canEdit || canDelete
    return (
        <Card className="overflow-hidden">
            <CardContent className="p-4">
                <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                        <div
                            className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--primary-light)]">
                            <DoorOpen className="h-5 w-5 text-primary"/>
                        </div>
                        <div>
                            <p className="font-semibold text-foreground">ห้อง {room.name}</p>
                            {/*<p className="text-sm text-muted-foreground">{room.floor}</p>*/}
                        </div>
                    </div>
                    {canManage && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                    <MoreHorizontal className="h-4 w-4"/>
                                    <span className="sr-only">เปิดเมนู</span>
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                {canEdit && (
                                    <DropdownMenuItem onClick={onEdit}>
                                        <Pencil className="mr-2 h-4 w-4"/>
                                        แก้ไข
                                    </DropdownMenuItem>
                                )}
                                {canEdit && canDelete && <DropdownMenuSeparator/>}
                                {canDelete && (
                                    <DropdownMenuItem
                                        className="text-destructive focus:text-destructive"
                                        onClick={onDelete}
                                    >
                                        <Trash2 className="mr-2 h-4 w-4"/>
                                        ลบ
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
                <div className="mt-4 flex items-center justify-between">
                    <div>
                        <p className="text-lg font-bold text-foreground">
                            ฿{room.baseRent.toLocaleString()}
                        </p>
                        <p className="text-xs text-muted-foreground">ต่อเดือน</p>
                    </div>
                    <StatusBadge status={room.status}/>
                </div>
            </CardContent>
        </Card>
    )
}

export default function RoomsPage() {
    useRequirePermission('view_room')
    const {hasPermission} = useDashboardProfile()
    const canAdd = hasPermission('add_room')
    const canEdit = hasPermission('change_room')
    const canDelete = hasPermission('delete_room')
    const canManage = canEdit || canDelete

    const defaultValues: RoomCommand = {
        name: "",
        baseRent: 0.00,
        roomTypeId: 0,
        status: "VACANT",
    }
    const [rooms, setRooms] = useState<RoomCommand[]>([])
    const [searchQuery, setSearchQuery] = useState("")
    const [statusFilter, setStatusFilter] = useState<string>("all")
    const [floorFilter] = useState<string>("all")
    const [addDialogOpen, setAddDialogOpen] = useState(false)
    const [editDialogOpen, setEditDialogOpen] = useState(false)
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
    const [selectedRoom, setSelectedRoom] = useState<RoomCommand>(defaultValues)
    const [isFetch, setIsFetch] = useState(true)
    const [isDeleting, setIsDeleting] = useState(false)

    const filteredRooms = useMemo(() => {
        return rooms.filter((room) => {
            const matchesSearch = room.name.toLowerCase().includes(searchQuery.toLowerCase())
            const matchesStatus = statusFilter === "all" || room.status === statusFilter
            const matchesFloor = floorFilter === "all" || room.status === floorFilter
            return matchesSearch && matchesStatus && matchesFloor
        })
    }, [rooms, searchQuery, statusFilter, floorFilter])

    const handleDeleteRoom = async () => {
        if (selectedRoom) {
            try {
                setIsDeleting(true)
                const response = await roomDeleteAction(selectedRoom.id as string)
                if (isResponseError(response)) {
                    toast.error(t(response.message))
                } else {
                    setIsFetch(true)
                    toast.success(t(MessageKeyMap.success.delete))
                }
            } catch {
                toast.error(t(MessageKeyMap.error.cannotDelete))
            } finally {
                setIsDeleting(false)
                setDeleteDialogOpen(false)
                setSelectedRoom(defaultValues)
            }
        }
    }
    const onSuccess = (mode: 'add' | 'edit') => {
        if (mode === 'add') setAddDialogOpen(false)
        else setEditDialogOpen(false)
        setIsFetch(true)
    }
    const stats = useMemo(() => {
        const total = rooms.length
        const occupied = rooms.filter((r) => r.status === "OCCUPIED").length
        const vacant = rooms.filter((r) => r.status === "VACANT").length
        const maintenance = 0
        return {total, occupied, vacant, maintenance}
    }, [rooms])

    useEffect(() => {
        async function fetchStats() {
            const res = await roomListAction({
                skip: 0,
                take: 1000,
            });
            if (isResponseError(res)) return;
            setRooms(res.data);
            setIsFetch(false);
        }

        if (isFetch)
            fetchStats();
    }, [isFetch]);

    if (isFetch) {
        return <RoomsPageSkeleton/>
    }

    return (
        <>
            {/* Page Header */}
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-foreground md:text-3xl">จัดการห้องพัก</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        จัดการห้องพักทั้งหมดและสถานะของห้อง
                    </p>
                </div>
                {canAdd && (
                    <Button
                        data-tour="rooms-add-button"
                        onClick={() => setAddDialogOpen(true)}
                        className="w-full bg-primary text-white hover:bg-[var(--primary-hover)] sm:w-auto"
                    >
                        <Plus className="mr-2 h-4 w-4"/>
                        เพิ่มห้องใหม่
                    </Button>
                )}
            </div>

            {/* Quick Stats - 3 cols */}
            <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4" data-tour="rooms-stats">
                <Card className="border-l-4 border-l-primary">
                    <CardContent className="p-3 sm:p-4">
                        <div className="flex items-center gap-2 sm:gap-3">
                            <div
                                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-light)] sm:h-10 sm:w-10">
                                <Building className="h-4 w-4 text-primary sm:h-5 sm:w-5"/>
                            </div>
                            <div>
                                <p className="text-xl font-bold text-foreground sm:text-2xl">{stats.total}</p>
                                <p className="text-[10px] text-muted-foreground sm:text-xs">ห้องทั้งหมด</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
                <Card className="border-l-4 border-l-primary">
                    <CardContent className="p-3 sm:p-4">
                        <div className="flex items-center gap-2 sm:gap-3">
                            <div
                                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-light)] sm:h-10 sm:w-10">
                                <DoorOpen className="h-4 w-4 text-primary sm:h-5 sm:w-5"/>
                            </div>
                            <div>
                                <p className="text-xl font-bold text-foreground sm:text-2xl">{stats.occupied}</p>
                                <p className="text-[10px] text-muted-foreground sm:text-xs">มีผู้เช่า</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
                <Card className="border-l-4 border-l-[var(--accent-yellow)]">
                    <CardContent className="p-3 sm:p-4">
                        <div className="flex items-center gap-2 sm:gap-3">
                            <div
                                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-yellow-light)] sm:h-10 sm:w-10">
                                <DoorOpen className="h-4 w-4 text-[var(--accent-yellow)] sm:h-5 sm:w-5"/>
                            </div>
                            <div>
                                <p className="text-xl font-bold text-foreground sm:text-2xl">{stats.vacant}</p>
                                <p className="text-[10px] text-muted-foreground sm:text-xs">ว่าง</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Filters */}
            <Card>
                <CardHeader className="pb-4">
                    <div className="flex flex-col gap-4">
                        <CardTitle className="text-lg font-semibold">ห้องพักทั้งหมด</CardTitle>
                        <div className="flex flex-col gap-3 sm:flex-row">
                            {/* Search - half width on desktop */}
                            <div className="relative sm:flex-1">
                                <Search
                                    className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                <Input
                                    placeholder="ค้นหาหมายเลขห้อง..."
                                    className="w-full pl-9"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                            </div>
                            {/* Status filter - half width on desktop */}
                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger className="w-full sm:flex-1">
                                    <Filter className="mr-2 h-4 w-4 shrink-0"/>
                                    <SelectValue placeholder="สถานะ"/>
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">ทุกสถานะ</SelectItem>
                                    <SelectItem value="OCCUPIED">มีผู้เช่า</SelectItem>
                                    <SelectItem value="VACANT">ว่าง</SelectItem>
                                    {/*<SelectItem value="Maintenance">ซ่อมบำรุง</SelectItem>*/}
                                </SelectContent>
                            </Select>
                            {/*<Select value={floorFilter} onValueChange={setFloorFilter}>*/}
                            {/*    <SelectTrigger className="w-full sm:w-56">*/}
                            {/*        <Building className="mr-2 h-4 w-4 shrink-0"/>*/}
                            {/*        <SelectValue placeholder="ชั้น"/>*/}
                            {/*    </SelectTrigger>*/}
                            {/*    <SelectContent>*/}
                            {/*        <SelectItem value="all">ทุกชั้น</SelectItem>*/}
                            {/*        <SelectItem value="1st Floor">ชั้น 1</SelectItem>*/}
                            {/*        <SelectItem value="2nd Floor">ชั้น 2</SelectItem>*/}
                            {/*        <SelectItem value="3rd Floor">ชั้น 3</SelectItem>*/}
                            {/*    </SelectContent>*/}
                            {/*</Select>*/}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    {/* Mobile: Card view */}
                    <div className="grid gap-3 p-4 sm:hidden">
                        {filteredRooms.length === 0 ? (
                            <div className="py-8 text-center text-muted-foreground">
                                ไม่พบห้องพัก
                            </div>
                        ) : (
                            filteredRooms.map((room) => (
                                <RoomCard
                                    key={room.id}
                                    room={room}
                                    onEdit={() => {
                                        setSelectedRoom(room)
                                        setEditDialogOpen(true)
                                    }}
                                    onDelete={() => {
                                        setSelectedRoom(room)
                                        setDeleteDialogOpen(true)
                                    }}
                                    canEdit={canEdit}
                                    canDelete={canDelete}
                                />
                            ))
                        )}
                    </div>

                    {/* Desktop: Table view */}
                    <div className="hidden overflow-x-auto sm:block">
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-muted/50 hover:bg-muted/50">
                                    <TableHead className="font-semibold">หมายเลขห้อง</TableHead>
                                    <TableHead className="font-semibold">ชั้น</TableHead>
                                    <TableHead className="font-semibold">ราคาต่อเดือน</TableHead>
                                    <TableHead className="font-semibold">สถานะ</TableHead>
                                    {canManage && <TableHead className="text-right font-semibold">การจัดการ</TableHead>}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredRooms.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={canManage ? 5 : 4} className="h-24 text-center">
                                            <p className="text-muted-foreground">ไม่พบห้องพัก</p>
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    filteredRooms.map((room) => (
                                        <TableRow key={room.id} className="hover:bg-muted/30">
                                            <TableCell className="font-medium">
                                                <div className="flex items-center gap-2">
                                                    <div
                                                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-light)]">
                                                        <DoorOpen className="h-4 w-4 text-primary"/>
                                                    </div>
                                                    ห้อง {room.name}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-muted-foreground">
                                                {statusLabel[room.status]}
                                            </TableCell>
                                            <TableCell>
                            <span className="font-medium text-foreground">
                              ฿{room.baseRent.toLocaleString()}
                            </span>
                                                <span className="text-muted-foreground">/เดือน</span>
                                            </TableCell>
                                            <TableCell>
                                                <StatusBadge status={room.status}/>
                                            </TableCell>
                                            {canManage && (
                                            <TableCell className="text-right">
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-8 w-8">
                                                            <MoreHorizontal className="h-4 w-4"/>
                                                            <span className="sr-only">เปิดเมนู</span>
                                                        </Button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end">
                                                        {canEdit && (
                                                        <DropdownMenuItem
                                                            onClick={() => {
                                                                setSelectedRoom(room)
                                                                setEditDialogOpen(true)
                                                            }}
                                                        >
                                                            <Pencil className="mr-2 h-4 w-4"/>
                                                            แก้ไข
                                                        </DropdownMenuItem>
                                                        )}
                                                        {canEdit && canDelete && <DropdownMenuSeparator/>}
                                                        {canDelete && (
                                                        <DropdownMenuItem
                                                            className="text-destructive focus:text-destructive"
                                                            onClick={() => {
                                                                setSelectedRoom(room)
                                                                setDeleteDialogOpen(true)
                                                            }}
                                                        >
                                                            <Trash2 className="mr-2 h-4 w-4"/>
                                                            ลบ
                                                        </DropdownMenuItem>
                                                        )}
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            </TableCell>
                                            )}
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                    {/* Table Footer */}
                    <div className="flex items-center justify-between border-t border-border px-4 py-3">
                        <p className="text-sm text-muted-foreground">
                            แสดง {filteredRooms.length} จาก {rooms.length} ห้อง
                        </p>
                    </div>
                </CardContent>
            </Card>

            {/* Add Room Dialog */}
            <RoomDialog
                open={addDialogOpen}
                onOpenChange={setAddDialogOpen}
                mode="add"
                onSuccess={() => onSuccess('add')}
                room={defaultValues}
            />

            {/* Edit Room Dialog */}
            <RoomDialog
                open={editDialogOpen}
                onOpenChange={setEditDialogOpen}
                room={selectedRoom}
                mode="edit"
                onSuccess={() => onSuccess('edit')}
            />

            {/* Delete Confirmation Dialog */}
            <DeleteDialog
                open={deleteDialogOpen}
                onOpenChange={setDeleteDialogOpen}
                room={selectedRoom}
                onConfirm={handleDeleteRoom}
                isDeleting={isDeleting}
            />
        </>
    )
}
