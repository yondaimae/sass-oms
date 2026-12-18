'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission";
import {useEffect, useState} from "react";
import {CalendarClock, Lock, Pencil, Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {BillingConfigListItem} from "@/server/billing/applications/dto/billingConfig.dto";
import {billingConfigListAction} from "@/server/billing/infrastructure/actions/billingConfigList.action";
import {useModal} from "@/hooks/useModal";
import FormDialog from "@/components/common/dialog/formDialog";
import BillingConfigForm from "@/components/billing-config/form";
import {SettingsListSkeleton} from "@/components/dashboard/settings-list-skeleton";

export default function BillingConfigPage() {
    useRequirePermission('view_setting');
    const defaultValues: BillingConfigListItem = {
        cutoffDay: 25,
        invoiceOrientation: 'PORTRAIT',
        isLocked: false,
    };
    const [isFetch, setIsFetch] = useState(true);
    const [data, setData] = useState<BillingConfigListItem[]>([]);
    const [total, setTotal] = useState(0);
    const [selectedItem, setSelectedItem] = useState<BillingConfigListItem>(defaultValues);
    const [mode, setMode] = useState<"add" | "edit">("add");
    const {isOpen, toggle} = useModal();

    const handleOpenAddItem = () => {
        setSelectedItem(defaultValues);
        setMode("add");
        toggle();
    };
    const handleOpenEditItem = (item: BillingConfigListItem) => {
        setSelectedItem(item);
        setMode("edit");
        toggle();
    };
    const handleSuccess = () => {
        setIsFetch(true);
        toggle();
    };

    useEffect(() => {
        async function fetchData() {
            const res = await billingConfigListAction({skip: 0, take: 1000});
            if (!isResponseError(res)) {
                setData(res.data);
                setTotal(res.total);
            }
            setIsFetch(false);
        }

        if (isFetch) fetchData();
    }, [isFetch]);

    if (isFetch) {
        return <SettingsListSkeleton columns={2}/>
    }

    return (
        <>
                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h1 className="text-2xl font-bold text-foreground md:text-3xl">การตั้งค่าใบแจ้งหนี้</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                จัดการรอบตัดบิลสำหรับใบแจ้งหนี้
                            </p>
                        </div>
                        {data.length === 0 && (
                            <Button
                                onClick={handleOpenAddItem}
                                className="w-full bg-primary text-white hover:bg-[var(--primary-hover)] sm:w-auto"
                            >
                                <Plus className="mr-2 h-4 w-4"/>
                                เพิ่มการตั้งค่า
                            </Button>
                        )}
                    </div>

                    <Card>
                        <CardHeader className="pb-4">
                            <CardTitle className="text-lg font-semibold">รอบตัดบิล</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div className="grid gap-3 p-4 sm:hidden">
                                {data.length === 0 ? (
                                    <div className="rounded-lg border border-dashed p-8 text-center">
                                        <p className="text-sm text-muted-foreground">ไม่พบข้อมูล</p>
                                    </div>
                                ) : (
                                    data.map((item) => (
                                        <Card key={item.id} className="overflow-hidden">
                                            <CardContent className="p-4">
                                                <div className="flex items-center justify-between gap-3">
                                                    <div className="flex min-w-0 items-center gap-3">
                                                        <div
                                                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-light)]">
                                                            <CalendarClock className="h-5 w-5 text-primary"/>
                                                        </div>
                                                        <div className="min-w-0">
                                                            <p className="flex items-center gap-1.5 truncate font-semibold text-foreground">
                                                                ตัดรอบทุกวันที่ {item.cutoffDay}
                                                                {item.isLocked && <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500"/>}
                                                            </p>
                                                            <p className="truncate text-sm text-muted-foreground">
                                                                ของทุกเดือน
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 shrink-0"
                                                        onClick={() => handleOpenEditItem(item)}
                                                    >
                                                        <Pencil className="h-4 w-4"/>
                                                        <span className="sr-only">แก้ไข</span>
                                                    </Button>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    ))
                                )}
                            </div>
                            <div className="hidden overflow-x-auto sm:block">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-muted/50 hover:bg-muted/50">
                                            <TableHead className="font-semibold">วันตัดรอบบิล</TableHead>
                                            <TableHead className="text-right font-semibold">&nbsp;</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {data.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={2} className="h-24 text-center">
                                                    <p className="text-muted-foreground">ไม่พบข้อมูล</p>
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            data.map((item) => (
                                                <TableRow key={item.id} className="hover:bg-muted/30">
                                                    <TableCell className="font-medium">
                                                        <div className="flex items-center gap-2">
                                                            <div
                                                                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-light)]">
                                                                <CalendarClock className="h-4 w-4 text-primary"/>
                                                            </div>
                                                            ทุกวันที่ {item.cutoffDay} ของเดือน
                                                            {item.isLocked && <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500"/>}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8"
                                                            onClick={() => handleOpenEditItem(item)}
                                                        >
                                                            <Pencil className="h-4 w-4"/>
                                                            <span className="sr-only">แก้ไข</span>
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                            <div className="flex items-center justify-between border-t border-border px-4 py-3">
                                <p className="text-sm text-muted-foreground">
                                    แสดง {data.length} จาก {total} รายการ
                                </p>
                            </div>
                        </CardContent>
                    </Card>
            <FormDialog
                open={isOpen}
                onOpenChange={toggle}
                mode={mode}
                title={{add: "เพิ่มการตั้งค่าใบแจ้งหนี้", edit: "แก้ไขการตั้งค่าใบแจ้งหนี้"}}
                description={{
                    add: "กำหนดวันตัดรอบบิลสำหรับใบแจ้งหนี้",
                    edit: "แก้ไขวันตัดรอบบิลสำหรับใบแจ้งหนี้",
                }}
            >
                <BillingConfigForm
                    onSuccess={handleSuccess}
                    mode={mode}
                    defaultValues={selectedItem}
                    isLocked={selectedItem.isLocked}
                />
            </FormDialog>
        </>
    )
}
