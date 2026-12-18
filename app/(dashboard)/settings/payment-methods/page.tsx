'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission";
import {useEffect, useState} from "react";
import {Button} from "@/components/ui/button";
import {MoreHorizontal, Pencil, Plus, Trash2} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {useModal} from "@/hooks/useModal";
import FormDialog from "@/components/common/dialog/formDialog";
import PaymentMethodForm from "@/components/payment-method/form";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {paymentMethodListAction} from "@/server/billing/infrastructure/actions/paymentMethodList.action";
import {IResponsePaymentMethod, PaymentMethodCommand} from "@/server/billing/applications/dto/paymentMethod.dto";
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
import {paymentMethodDeleteAction} from "@/server/billing/infrastructure/actions/paymentMethodDelete.action";
import {SettingsListSkeleton} from "@/components/dashboard/settings-list-skeleton";
import {useRouter} from "next/navigation";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";
import {PaymentSetupSkip} from "./components/PaymentSetupSkip";
import {nextAfterPaymentSkip} from "./components/paymentSetupSkipNext";
import {ChannelDetail, paymentTypeLabel, StatusBadge} from "./components/paymentMethodDisplay";
import {PaymentMethodCard} from "./components/PaymentMethodCard";
import {PaymentMethodEmptyState} from "./components/PaymentMethodEmptyState";

const MAX_PAYMENT_METHODS_PER_WORKSPACE = 2;

export default function PaymentMethodPage() {
    useRequirePermission('view_setting');
    const router = useRouter();
    // checklist สดจาก layout (ไม่มี cache) — อ่านไม่ได้ (null) ถือว่าขั้นนี้เสร็จ = ไม่แสดงปุ่มข้าม
    const {checklist} = useDashboardProfile();
    const defaultValues: PaymentMethodCommand = {
        type: "PROMPTPAY_QR",
        label: "",
        isActive: true,
        sortOrder: 0,
    }
    const defaultDeleteValues: { name: string, id: string } = {name: "", id: ""}
    const [isFetch, setIsFetch] = useState(true)
    const [data, setData] = useState<IResponsePaymentMethod[]>([])
    const [total, setTotal] = useState(0)
    const [selectedItem, setSelectedItem] = useState<PaymentMethodCommand>(defaultValues)
    const [selectItemDelete, setSelectedItemDelete] = useState<{ name: string, id: string }>(defaultDeleteValues)
    const [mode, setMode] = useState<"add" | "edit">("add")
    const [isDeleting, setIsDeleting] = useState(false)
    const {isOpen, toggle} = useModal();
    const {isOpen: isOpenDeleteModal, toggle: toggleDeleteModal} = useModal();
    const title = "ช่องทางการชำระเงิน"
    const description = "จัดการช่องทางที่ผู้เช่าจะเห็นตอนจ่ายเงิน เช่น พร้อมเพย์ หรือโอนผ่านธนาคาร (สูงสุด 2 ช่องทาง)"
    const titleButtonAdd = "เพิ่มช่องทางใหม่"
    const cardTitle = "รายการช่องทางการชำระเงิน"
    const titleModal = {add: "เพิ่มช่องทางใหม่", edit: "แก้ไขช่องทาง"}
    const descriptionModal = {add: "เพิ่มช่องทางการชำระเงินใหม่สำหรับหอพัก", edit: "แก้ไขช่องทางการชำระเงิน"}
    const isLimitReached = total >= MAX_PAYMENT_METHODS_PER_WORKSPACE

    const handleOpenAddItem = () => {
        setSelectedItem(defaultValues)
        setMode("add")
        toggle()
    }
    const handleOpenEditItem = (item: IResponsePaymentMethod) => {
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
        if (selectItemDelete.id) {
            try {
                setIsDeleting(true)
                const response = await paymentMethodDeleteAction(selectItemDelete.id)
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
                setSelectedItemDelete(defaultDeleteValues)
            }
        }
    }
    useEffect(() => {
        async function fetchData() {
            const res = await paymentMethodListAction({skip: 0, take: 1000});
            if (!isResponseError(res)) {
                setData(res.data);
                setTotal(res.total);
                setIsFetch(false)
            }
        }

        if (isFetch)
            fetchData();
    }, [isFetch]);

    if (isFetch) {
        return <SettingsListSkeleton columns={5}/>
    }

    // K9-1 — ขั้นสุดท้าย: refresh ให้ OnboardingCompleteRedirect พาไปแดชบอร์ด, ยังขาดขั้นอื่น: /settings redirect ไปขั้นถัดไป
    const handleSkipped = () => {
        if (nextAfterPaymentSkip(checklist) === 'refresh') {
            router.refresh()
        } else {
            router.push("/settings")
        }
    }

    const isEmpty = total === 0
    const toDeleteItem = (item: IResponsePaymentMethod) => ({name: item.label, id: item.id as string})

    return (
        <>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-foreground md:text-3xl">{title}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {description}
                    </p>
                </div>
                {/* K17 — ตอนว่างปุ่มหลักอยู่ใน empty state ปุ่มเดียว */}
                {!isEmpty && (
                    <Button
                        onClick={handleOpenAddItem}
                        disabled={isLimitReached}
                        title={isLimitReached ? "จำกัดสูงสุด 2 ช่องทางต่อหอพัก" : undefined}
                        className="w-full bg-primary text-white hover:bg-[var(--primary-hover)] sm:w-auto"
                    >
                        <Plus className="mr-2 h-4 w-4"/>
                        {titleButtonAdd}
                    </Button>
                )}
            </div>
            <PaymentSetupSkip
                total={total}
                paymentStepDone={checklist?.hasPaymentMethod ?? true}
                onSkipped={handleSkipped}
            />
            {isEmpty ? (
                <PaymentMethodEmptyState onAdd={handleOpenAddItem}/>
            ) : (
                <Card className="gap-0 overflow-hidden py-0">
                    <CardHeader className="px-4 pt-4 pb-3 sm:px-6">
                        <CardTitle className="text-lg font-semibold">{cardTitle}</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        {/* K17 — มือถือเป็นการ์ด desktop เป็นตาราง (K16 guard: architecture/mobileListVisibility.ts) */}
                        <div className="grid gap-3 px-4 pb-4 sm:hidden">
                            {data.map((item) => (
                                <PaymentMethodCard
                                    key={item.id}
                                    item={item}
                                    onEdit={() => handleOpenEditItem(item)}
                                    onDelete={() => handleDeleteDialogOpen(toDeleteItem(item))}
                                />
                            ))}
                        </div>
                        <div className="hidden overflow-x-auto sm:block">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                                        <TableHead className="font-semibold">ชื่อที่แสดง</TableHead>
                                        <TableHead className="font-semibold">ประเภท</TableHead>
                                        <TableHead className="font-semibold">รายละเอียด</TableHead>
                                        <TableHead className="font-semibold">เปิดใช้งาน</TableHead>
                                        <TableHead className="text-right font-semibold">&nbsp;</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.map((item) => (
                                        <TableRow key={item.id} className="hover:bg-muted/30">
                                            <TableCell className="font-medium">{item.label}</TableCell>
                                            <TableCell>{paymentTypeLabel(item.type)}</TableCell>
                                            <TableCell>
                                                <ChannelDetail item={item}/>
                                            </TableCell>
                                            <TableCell className="text-muted-foreground">
                                                <StatusBadge status={item.isActive}/>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <Button variant="ghost" size="icon" className="h-8 w-8">
                                                            <MoreHorizontal className="h-4 w-4"/>
                                                            <span className="sr-only">Open menu</span>
                                                        </Button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end">
                                                        <DropdownMenuItem onClick={() => handleOpenEditItem(item)}>
                                                            <Pencil className="mr-2 h-4 w-4"/>
                                                            แก้ไข
                                                        </DropdownMenuItem>
                                                        <DropdownMenuSeparator/>
                                                        <DropdownMenuItem
                                                            className="text-destructive focus:text-destructive"
                                                            onClick={() => handleDeleteDialogOpen(toDeleteItem(item))}
                                                        >
                                                            <Trash2 className="mr-2 h-4 w-4"/>
                                                            ลบ
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                        <div className="flex items-center justify-between border-t border-border px-4 py-3">
                            <p className="text-sm text-muted-foreground">
                                แสดง {total} จาก {MAX_PAYMENT_METHODS_PER_WORKSPACE} ช่องทางสูงสุด
                            </p>
                        </div>
                    </CardContent>
                </Card>
            )}
            <FormDialog
                open={isOpen}
                onOpenChange={toggle}
                mode={mode}
                title={titleModal}
                description={descriptionModal}
            >
                <PaymentMethodForm
                    onSuccess={handleSuccess}
                    mode={mode}
                    defaultValues={selectedItem}
                />
            </FormDialog>
            <DeleteDialog
                open={isOpenDeleteModal}
                onOpenChange={toggleDeleteModal}
                onConfirm={handleDelete}
                isDeleting={isDeleting}
                item={selectItemDelete}/>
        </>
    )
}
