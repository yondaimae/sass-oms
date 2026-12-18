'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {useEffect, useState} from "react";
import {Button} from "@/components/ui/button";
import {CircleDollarSign, MoreHorizontal, Pencil, Plus, Search, Trash2} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {Input} from "@/components/ui/input";
import {useModal} from "@/hooks/useModal";
import FormDialog from "@/components/common/dialog/formDialog";
import CommonExpenseForm from "@/components/common-expense/form";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {commonExpenseListAction} from "@/server/billing/infrastructure/actions/commonExpenseList.action";
import {CommonExpenseCommand} from "@/server/billing/applications/dto/commonExpense.dto";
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
import {commonExpenseDeleteAction} from "@/server/billing/infrastructure/actions/commonExpenseDelete.action";
import {SettingsListSkeleton} from "@/components/dashboard/settings-list-skeleton";
import {CommonExpenseNotCollected} from "./components/CommonExpenseNotCollected";

// APP-04a — FIXED (แถวเก่า) คำนวณต่อห้องมาตลอด จึงแสดงเป็น "ต่อห้อง" เหมือน PER_ROOM
const METHOD_LABEL_KEY = {
    FIXED: MessageKeyMap.content.commonExpenseMethodPerRoom,
    PER_ROOM: MessageKeyMap.content.commonExpenseMethodPerRoom,
    PER_PERSON: MessageKeyMap.content.commonExpenseMethodPerPerson,
} as const;

function StatusBadge({status}: { status: boolean }) {
    const styles = status ? "bg-[var(--primary-light)] text-primary" : "bg-[var(--accent-yellow-light)] text-[var(--accent-yellow)]"
    const dotStyles = status ? "bg-primary" : "bg-[var(--accent-yellow)]"
    return (
        <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles}`}
        >
      <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${dotStyles}`}/>
            {status}
    </span>
    )
}

export default function CommonExpensePage() {
    useRequirePermission('view_setting');
    const defaultValues: CommonExpenseCommand = {
        name: "",
        amount: 0,
        method: "PER_ROOM",
        isActive: true,
    }
    const defaultDeleteValues: { name: string, id: string } = {name: "", id: ""}
    const [searchQuery, setSearchQuery] = useState("")
    const [isFetch, setIsFetch] = useState(true)
    const [data, setData] = useState<CommonExpenseCommand[]>([])
    const [total, setTotal] = useState(0)
    const [notCollected, setNotCollected] = useState(false)
    const [selectedItem, setSelectedItem] = useState<CommonExpenseCommand>(defaultValues)
    const [selectItemDelete, setSelectedItemDelete] = useState<{ name: string, id: string }>(defaultDeleteValues)
    const [mode, setMode] = useState<"add" | "edit">("add")
    const [isDeleting, setIsDeleting] = useState(false)
    const {isOpen, toggle} = useModal();
    const {isOpen: isOpenDeleteModal, toggle: toggleDeleteModal} = useModal();
    const title = "การจัดการค่าใช้จ่ายส่วนกลาง"
    const description = "กำหนดและบริหารจัดการค่าใช้จ่ายที่เกิดขึ้นประจำสำหรับพื้นที่ส่วนกลาง"
    const titleButtonAdd = "เพิ่มค่าใช้จ่ายใหม่"
    const cardTitle = "รายการค่าใช้จ่ายส่วนกลาง"
    const titleModal = {add: "เพิ่มค่าใช้จ่ายส่วนกลาง", edit: "แก้ไขค่าใช้จ่ายส่วนกลาง"}
    const descriptionModal = {
        add: "เก็บทุกห้องเท่ากันทุกเดือน เช่น ค่าขยะ 50 บาท ต่อห้อง ต่อเดือน",
        edit: "แก้ไขค่าใช้จ่ายส่วนกลางนี้ — เก็บทุกห้องเท่ากันทุกเดือน",
    }
    const handleOpenAddItem = () => {
        setSelectedItem(defaultValues)
        setMode("add")
        toggle()
    }
    const handleOpenEditItem = (item: CommonExpenseCommand) => {
        setSelectedItem(item)
        setMode("edit")
        toggle()
    }
    const handleSuccess = () => {
        setIsFetch(true)
        toggle()
    }
    const handleDeleteDialogOpen = (item: { name: string, id: string }) => {
        setSelectedItemDelete(item)
        toggleDeleteModal()
    }
    const handleDelete = async () => {
        if (selectedItem) {
            try {
                setIsDeleting(true)
                const response = await commonExpenseDeleteAction(selectItemDelete.id as string)
                if (isResponseError(response)) {
                    toast.error(t(response.message))
                } else {
                    setIsFetch(true)
                    toast.success(t(MessageKeyMap.success.delete))
                    void warnIfDraftBill()
                }
            } catch {
                toast.error(t(MessageKeyMap.error.cannotDelete))
            } finally {
                setIsDeleting(false)
                setSelectedItemDelete(defaultDeleteValues)
            }
        }
    }
    useEffect(() => {
        async function fetchData() {
            const res = await commonExpenseListAction({skip: 0, take: 1000});
            if (!isResponseError(res)) {
                setData(res.data);
                setTotal(res.total);
                setNotCollected(res.notCollected ?? false);
                setIsFetch(false)
            }
        }

        if (isFetch)
            fetchData();
    }, [isFetch]); // รันครั้งเดียวตอนโหลดหน้า

    if (isFetch) {
        return <SettingsListSkeleton columns={5} hasMobileCards={false} filterFields={1}/>
    }

    return (
        <>
                    {/* Page Header */}
                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h1 className="text-2xl font-bold text-foreground md:text-3xl">{title}</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {description}
                            </p>
                        </div>
                        <Button
                            onClick={handleOpenAddItem}
                            className="w-full bg-primary text-white hover:bg-[var(--primary-hover)] sm:w-auto"
                        >
                            <Plus className="mr-2 h-4 w-4"/>
                            {titleButtonAdd}
                        </Button>
                    </div>
                    <CommonExpenseNotCollected total={total} notCollected={notCollected} onDone={() => setIsFetch(true)}/>
                    {/* Filters */}
                    <Card>
                        <CardHeader className="pb-4">
                            <div className="flex flex-col gap-4">
                                <CardTitle className="text-lg font-semibold">{cardTitle}</CardTitle>
                                <div className="flex flex-col gap-3">
                                    {/* Search - full width on mobile */}
                                    <div className="relative">
                                        <Search
                                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                        <Input
                                            placeholder="ค้นหาหมายเลขค่าใช้จ่าย..."
                                            className="w-full pl-9"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-muted/50 hover:bg-muted/50">
                                            <TableHead className="font-semibold">รายการ</TableHead>
                                            <TableHead className="font-semibold">ราคา</TableHead>
                                            <TableHead className="font-semibold">รูปแบบ</TableHead>
                                            <TableHead className="font-semibold">เปิดใช้งาน</TableHead>
                                            <TableHead className="text-right font-semibold">&nbsp;</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {
                                            total === 0 ? (
                                                <TableRow>
                                                    <TableCell colSpan={5} className="h-24 text-center">
                                                        <p className="text-muted-foreground">ไม่พบข้อมูล</p>
                                                    </TableCell>
                                                </TableRow>
                                            ) : (
                                                data.map((item: CommonExpenseCommand, index: number) => (
                                                    <TableRow key={index} className="hover:bg-muted/30">
                                                        <TableCell className="font-medium">
                                                            <div className="flex items-center gap-2">
                                                                <div
                                                                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${item.isActive ? 'bg-[var(--primary-light)]' : 'bg-[var(--accent-yellow-light)]'}`}>
                                                                    <CircleDollarSign
                                                                        className={`h-4 w-4 ${item.isActive ? 'text-primary' : 'text-[var(--accent-yellow)]'}`}/>
                                                                </div>
                                                                {item.name}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell>
                            <span className="font-medium text-foreground">
                              {item.amount.toLocaleString()}
                            </span>
                                                            <span className="text-muted-foreground"> {t(MessageKeyMap.content.commonExpenseAmountUnit)}</span>
                                                        </TableCell>
                                                        <TableCell>{t(METHOD_LABEL_KEY[item.method])}</TableCell>
                                                        <TableCell
                                                            className="text-muted-foreground">
                                                            <StatusBadge status={item.isActive}/>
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
                                                                        onClick={() => handleDeleteDialogOpen({
                                                                            name: item.name,
                                                                            id: item.id as string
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
                                            )
                                        }
                                    </TableBody>
                                </Table>
                            </div>
                            {/* Table Footer */}
                            <div className="flex items-center justify-between border-t border-border px-4 py-3">
                                <p className="text-sm text-muted-foreground">
                                    แสดง {total} จาก {total} รายการ
                                </p>
                            </div>
                        </CardContent>
                    </Card>
            {/* Common Expense Form Dialog */}
            <FormDialog
                open={isOpen}
                onOpenChange={toggle}
                mode={mode}
                title={titleModal}
                description={descriptionModal}
            >
                <CommonExpenseForm
                    onSuccess={handleSuccess}
                    mode={mode}
                    defaultValues={selectedItem}
                />
            </FormDialog>
            {/* Common Expense Form Dialog */}
            <DeleteDialog
                open={isOpenDeleteModal}
                onOpenChange={toggleDeleteModal}
                onConfirm={handleDelete}
                isDeleting={isDeleting}
                item={selectItemDelete}/>
        </>
    )
}
