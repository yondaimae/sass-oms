'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission";
import {useEffect, useMemo, useState} from "react";
import {Button} from "@/components/ui/button";
import {MoreHorizontal, Pencil, Plus, Trash2, Zap} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {useModal} from "@/hooks/useModal";
import FormDialog from "@/components/common/dialog/formDialog";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {IResponseListUtilitySetting, UtilitySettingCommand} from "@/server/billing/applications/dto/utilitySetting.dto";
import {utilitySettingListAction} from "@/server/billing/infrastructure/actions/utilitySettingList.action";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import DeleteDialog from "@/components/common/dialog/deleteDialog";
import {toast} from "sonner";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {utilitySettingDeleteAction} from "@/server/billing/infrastructure/actions/utilitySettingDelete.action";
import {UtilityRateCoverageWarning} from "./components/UtilityRateCoverageWarning";
import UtilitySettingForm from "@/components/utility-setting/form";
import {rateStartLabel, UNIT_PRICE_ROUND_DOWN_HINT} from "@/components/utility-setting/rateMonth";
import {formatUnitPrice} from "@/server/share/libs/money";

type UtilityRateRow = IResponseListUtilitySetting['data'][number];
import {SettingsListSkeleton} from "@/components/dashboard/settings-list-skeleton";

const TYPE_LABEL: Record<string, string> = {
    ELECTRIC: "ไฟฟ้า",
    WATER: "น้ำประปา",
};

function StatusBadge({status}: { status: boolean }) {
    const styles = status
        ? "bg-[var(--primary-light)] text-primary"
        : "bg-[var(--accent-yellow-light)] text-[var(--accent-yellow)]";
    const dotStyles = status ? "bg-primary" : "bg-[var(--accent-yellow)]";
    return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles}`}>
            <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${dotStyles}`}/>
            {status ? "เปิดใช้งาน" : "ปิดใช้งาน"}
        </span>
    );
}

function UtilityCard({
                         item,
                         onEdit,
                         onDelete,
                     }: {
    item: UtilityRateRow;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <Card className="overflow-hidden">
            <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${item.isActive ? 'bg-[var(--primary-light)]' : 'bg-[var(--accent-yellow-light)]'}`}>
                            <Zap
                                className={`h-5 w-5 ${item.isActive ? 'text-primary' : 'text-[var(--accent-yellow)]'}`}/>
                        </div>
                        <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{TYPE_LABEL[item.type] ?? item.type}</p>
                            <p className="truncate text-sm text-muted-foreground">ค่าสาธารณูปโภค</p>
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
                            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={onDelete}>
                                <Trash2 className="mr-2 h-4 w-4"/>
                                ลบ
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                    <div>
                        <p className="text-lg font-bold text-foreground">฿{formatUnitPrice(item.unitPrice)}</p>
                        <p className="text-xs text-muted-foreground">ต่อหน่วย</p>
                        {rateStartLabel(item.effectiveFromCycle) && (
                            <p className="text-xs text-muted-foreground">{rateStartLabel(item.effectiveFromCycle)}</p>
                        )}
                    </div>
                    <StatusBadge status={item.isActive}/>
                </div>
            </CardContent>
        </Card>
    );
}

export default function UtilityRatesPage() {
    useRequirePermission('view_setting');
    const defaultValues = {
        unitPrice: 0,
        isActive: true,
    } as UtilitySettingCommand;
    const defaultDeleteValues = {label: "", id: ""};

    const [isFetch, setIsFetch] = useState(true);
    const [data, setData] = useState<UtilityRateRow[]>([]);
    const [total, setTotal] = useState(0);
    const [selectedItem, setSelectedItem] = useState<UtilitySettingCommand>(defaultValues);
    const [selectItemDelete, setSelectedItemDelete] = useState<{ label: string; id: string }>(defaultDeleteValues);
    const [mode, setMode] = useState<"add" | "edit">("add");
    const [isDeleting, setIsDeleting] = useState(false);
    const {isOpen, toggle} = useModal();
    const {isOpen: isOpenDeleteModal, toggle: toggleDeleteModal} = useModal();

    const filteredData = useMemo(() => data, [data]);

    const handleOpenAddItem = () => {
        setSelectedItem(defaultValues);
        setMode("add");
        toggle();
    };

    const handleOpenEditItem = (item: UtilitySettingCommand) => {
        setSelectedItem(item);
        setMode("edit");
        toggle();
    };

    const handleSuccess = () => {
        setIsFetch(true);
        toggle();
    };

    const handleDeleteDialogOpen = (item: { label: string; id: string }) => {
        setSelectedItemDelete(item);
        toggleDeleteModal();
    };

    const handleDelete = async () => {
        try {
            setIsDeleting(true);
            const response = await utilitySettingDeleteAction(selectItemDelete.id);
            if (isResponseError(response)) {
                toast.error(t(response.message));
            } else {
                setIsFetch(true);
                toast.success(t(MessageKeyMap.success.delete));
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
            const res = await utilitySettingListAction({skip: 0, take: 1000});
            if (!isResponseError(res)) {
                setData(res.data);
                setTotal(res.total);
            }
            setIsFetch(false);
        }

        if (isFetch) fetchData();
    }, [isFetch]);

    if (isFetch) {
        return <SettingsListSkeleton columns={4}/>
    }

    return (
        <>
                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h1 className="text-2xl font-bold text-foreground md:text-3xl">อัตราค่าสาธารณูปโภค</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                กำหนดอัตราค่าไฟฟ้าและค่าน้ำประปาต่อหน่วยสำหรับการคำนวณค่าบริการ
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">{UNIT_PRICE_ROUND_DOWN_HINT}</p>
                        </div>
                        <Button
                            onClick={handleOpenAddItem}
                            className="w-full bg-primary text-white hover:bg-[var(--primary-hover)] sm:w-auto"
                        >
                            <Plus className="mr-2 h-4 w-4"/>
                            เพิ่มอัตราค่าบริการ
                        </Button>
                    </div>

                    <UtilityRateCoverageWarning types={data.filter((item) => item.isActive).map((item) => item.type)}/>

                    <Card>
                        <CardHeader className="pb-4">
                            <CardTitle className="text-lg font-semibold">รายการอัตราค่าสาธารณูปโภค</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            {/* Mobile card view */}
                            <div className="grid gap-3 p-4 sm:hidden">
                                {filteredData.length === 0 ? (
                                    <div className="rounded-lg border border-dashed p-8 text-center">
                                        <p className="text-sm text-muted-foreground">ไม่พบข้อมูล</p>
                                    </div>
                                ) : (
                                    filteredData.map((item) => (
                                        <UtilityCard
                                            key={item.id}
                                            item={item}
                                            onEdit={() => handleOpenEditItem(item)}
                                            onDelete={() => handleDeleteDialogOpen({
                                                label: TYPE_LABEL[item.type] ?? item.type,
                                                id: item.id as string,
                                            })}
                                        />
                                    ))
                                )}
                            </div>

                            {/* Desktop table view */}
                            <div className="hidden overflow-x-auto sm:block">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-muted/50 hover:bg-muted/50">
                                            <TableHead className="font-semibold">ประเภท</TableHead>
                                            <TableHead className="font-semibold">ราคาต่อหน่วย</TableHead>
                                            <TableHead className="font-semibold">สถานะ</TableHead>
                                            <TableHead className="text-right font-semibold">&nbsp;</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredData.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={4} className="h-24 text-center">
                                                    <p className="text-muted-foreground">ไม่พบข้อมูล</p>
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            filteredData.map((item) => (
                                                <TableRow key={item.id} className="hover:bg-muted/30">
                                                    <TableCell className="font-medium">
                                                        <div className="flex items-center gap-2">
                                                            <div
                                                                className={`flex h-8 w-8 items-center justify-center rounded-lg ${item.isActive ? 'bg-[var(--primary-light)]' : 'bg-[var(--accent-yellow-light)]'}`}>
                                                                <Zap
                                                                    className={`h-4 w-4 ${item.isActive ? 'text-primary' : 'text-[var(--accent-yellow)]'}`}/>
                                                            </div>
                                                            {TYPE_LABEL[item.type] ?? item.type}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        <span className="font-medium text-foreground">
                                                            ฿{formatUnitPrice(item.unitPrice)}
                                                        </span>
                                                        <span className="text-muted-foreground">/หน่วย</span>
                                                        {rateStartLabel(item.effectiveFromCycle) && (
                                                            <p className="text-xs text-muted-foreground">{rateStartLabel(item.effectiveFromCycle)}</p>
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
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
                                                                <DropdownMenuItem
                                                                    onClick={() => handleOpenEditItem(item)}>
                                                                    <Pencil className="mr-2 h-4 w-4"/>
                                                                    แก้ไข
                                                                </DropdownMenuItem>
                                                                <DropdownMenuSeparator/>
                                                                <DropdownMenuItem
                                                                    className="text-destructive focus:text-destructive"
                                                                    onClick={() => handleDeleteDialogOpen({
                                                                        label: TYPE_LABEL[item.type] ?? item.type,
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
                title={{add: "เพิ่มอัตราค่าบริการ", edit: "แก้ไขอัตราค่าบริการ"}}
                description={{
                    add: "กำหนดอัตราค่าสาธารณูปโภคใหม่สำหรับการคำนวณค่าบริการ",
                    edit: "แก้ไขอัตราค่าสาธารณูปโภคสำหรับการคำนวณค่าบริการ",
                }}
            >
                <UtilitySettingForm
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
                item={{name: selectItemDelete.label, id: selectItemDelete.id}}
            />
        </>
    )
}
