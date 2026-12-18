'use client'

import {useEffect, useMemo, useState} from "react";
import {useFieldArray, useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {z} from "zod";
import {Ban, CalendarClock, Info, type LucideIcon, Pencil, Plus, Trash2} from "lucide-react";
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {Tooltip, TooltipContent, TooltipTrigger} from "@/components/ui/tooltip";
import {invoiceItemReviseAction} from "@/server/billing/infrastructure/actions/invoiceItemRevise.action";
import {roomSubscriptionGroupOptionsAction} from "@/server/billing/infrastructure/actions/roomSubscriptionGroupOptions.action";
import {RoomSubscriptionGroupOption} from "@/server/billing/applications/dto/roomSubscription.dto";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {useFormAction} from "@/hooks/useFormAction";
import {categoryMeta, EditInvoiceData, formatCurrency} from "./billing.types";

function SectionHeader({icon: Icon, label, color, description}: { icon: LucideIcon; label: string; color: string; description?: string }) {
    return (
        <div className="flex items-center gap-2 pt-1">
            <Icon className="h-4 w-4 shrink-0" style={{color}}/>
            <h3 className="text-sm font-semibold text-foreground">{label}</h3>
            {description && (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground"/>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-64">{description}</TooltipContent>
                </Tooltip>
            )}
        </div>
    );
}

const meterItemSchema = z.object({
    newPrevReading: z.coerce.number({error: 'กรุณากรอกเลขมิเตอร์เก่า'}),
    newCurrReading: z.coerce.number({error: 'กรุณากรอกเลขมิเตอร์ใหม่'}),
}).refine((data) => data.newCurrReading >= data.newPrevReading, {
    message: 'เลขมิเตอร์ใหม่ต้องไม่น้อยกว่าเลขมิเตอร์เก่า',
    path: ['newCurrReading'],
});

// มิเตอร์ไม่ใช่ list — ห้องหนึ่งมีได้แค่ 1 รายการต่อ type (ELECTRIC/WATER) ต่อรอบบิลเท่านั้น (การันตีโดย
// MeterRecordAlreadyExistError ฝั่ง backend) จึงมีแค่ 2 slot คงที่ ไม่ใช่ array ที่เพิ่มได้ไม่จำกัดแบบ
// Adjustment/SpecialCharge/Subscription — ดู docs/fix/billing/missing-add-meter-record-edit-invoice.md
// ไม่มี unitPrice ในนี้โดยตั้งใจ — ราคาต่อหน่วยมาจาก Settings > Utility Rates เสมอ (resolve ที่ backend)
// ไม่ใช่ input ที่ผู้ใช้กรอกเอง เหมือนหน้า Meter Record ปกติที่ก็ไม่มี input นี้ต่อห้องเช่นกัน
const newMeterSlotSchema = z.object({
    prevReading: z.coerce.number({error: 'กรุณากรอกเลขมิเตอร์เก่า'}),
    currReading: z.coerce.number({error: 'กรุณากรอกเลขมิเตอร์ใหม่'}),
}).refine((data) => data.currReading >= data.prevReading, {
    message: 'เลขมิเตอร์ใหม่ต้องไม่น้อยกว่าเลขมิเตอร์เก่า',
    path: ['currReading'],
});

const adjustmentTypeEnum = z.enum(['DISCOUNT', 'SURCHARGE']);

const adjustmentItemSchema = z.object({
    name: z.string().min(1, 'กรุณาระบุชื่อรายการ'),
    amount: z.coerce.number({error: 'กรุณากรอกจำนวนเงิน'}).gt(0, 'จำนวนเงินต้องมากกว่า 0'),
    type: adjustmentTypeEnum,
    markedForDelete: z.boolean(),
});

const newAdjustmentSchema = z.object({
    name: z.string().min(1, 'กรุณาระบุชื่อรายการ'),
    amount: z.coerce.number({error: 'กรุณากรอกจำนวนเงิน'}).gt(0, 'จำนวนเงินต้องมากกว่า 0'),
    type: adjustmentTypeEnum,
});

const specialChargeItemSchema = z.object({
    description: z.string().min(1, 'กรุณาระบุรายการ'),
    amount: z.coerce.number({error: 'กรุณากรอกจำนวนเงิน'}).gt(0, 'จำนวนเงินต้องมากกว่า 0'),
    // 'none' = แก้ไขปกติ, 'waive' = ยกเลิกรายการ (terminal), 'defer' = เลื่อนไปเรียกเก็บงวดถัดไป
    deleteIntent: z.enum(['none', 'waive', 'defer']),
});

const newSpecialChargeSchema = z.object({
    description: z.string().min(1, 'กรุณาระบุรายการ'),
    amount: z.coerce.number({error: 'กรุณากรอกจำนวนเงิน'}).gt(0, 'จำนวนเงินต้องมากกว่า 0'),
});

// ชื่อแก้ไม่ได้ — เป็น key ของกลุ่มในหน้า Settings แก้ได้แค่ราคาของห้องนี้ ดู
// docs/fix/billing/edit-invoice-subscription-mechanic.md
const subscriptionItemSchema = z.object({
    amount: z.coerce.number({error: 'กรุณากรอกจำนวนเงิน'}).gt(0, 'จำนวนเงินต้องมากกว่า 0'),
    // 'none' = แก้ไขปกติ, 'removeFromBill' = ลบแค่บิลนี้บิลเดียว (เดือนหน้ายังเก็บต่อ),
    // 'cancelSubscription' = ยกเลิกบริการถาวร (เดือนหน้าไม่เก็บอีก) — ดู
    // docs/feature/billing/edit-invoice-room-subscription.md ข้อ 3.3
    deleteIntent: z.enum(['none', 'removeFromBill', 'cancelSubscription']),
});

// source = ชื่อกลุ่มที่เลือกจาก dropdown หรือ NEW_SUBSCRIPTION (พิมพ์ชื่อเอง) — '' = ยังไม่ได้เลือก
const NEW_SUBSCRIPTION = '__new__';
const newSubscriptionSchema = z.object({
    source: z.string().min(1, 'กรุณาเลือกรายการ'),
    name: z.string().min(1, 'กรุณาระบุรายการ'),
    amount: z.coerce.number({error: 'กรุณากรอกจำนวนเงิน'}).gt(0, 'จำนวนเงินต้องมากกว่า 0'),
});

const editInvoiceSchema = z.object({
    reason: z.string().min(1, 'กรุณาระบุเหตุผลการแก้ไข'),
    meterItems: z.array(meterItemSchema),
    newElectricMeter: newMeterSlotSchema.nullable(),
    newWaterMeter: newMeterSlotSchema.nullable(),
    adjustmentItems: z.array(adjustmentItemSchema),
    newAdjustments: z.array(newAdjustmentSchema),
    specialChargeItems: z.array(specialChargeItemSchema),
    newSpecialCharges: z.array(newSpecialChargeSchema),
    subscriptionItems: z.array(subscriptionItemSchema),
    newSubscriptions: z.array(newSubscriptionSchema),
});

type EditInvoiceFormValues = z.infer<typeof editInvoiceSchema>;

// 1 ห้องมีชื่อค่าบริการซ้ำไม่ได้ (กติกาเดียวกับหน้า Settings — backend เช็คซ้ำอีกชั้น) เช็คกับรายการเดิมของบิลและรายการใหม่ด้วยกันเอง
const withSubscriptionNameGuard = (existingNames: string[]) => editInvoiceSchema.superRefine((values, ctx) => {
    const seen = new Set(existingNames);
    values.newSubscriptions.forEach((item, index) => {
        const name = item.name.trim();
        if (!name) return;
        if (seen.has(name)) {
            ctx.addIssue({code: 'custom', message: 'ห้องนี้มีรายการนี้อยู่แล้ว', path: ['newSubscriptions', index, 'name']});
        }
        seen.add(name);
    });
});

interface EditInvoiceDialogProps {
    data: EditInvoiceData;
    onClose: () => void;
    onSuccess: () => void;
}

export function EditInvoiceDialog({data, onClose, onSuccess}: EditInvoiceDialogProps) {
    const existingSubscriptionNames = useMemo(() => data.subscriptionItems.map((item) => item.name), [data.subscriptionItems]);
    const form = useForm<z.input<typeof editInvoiceSchema>, unknown, EditInvoiceFormValues>({
        resolver: zodResolver(withSubscriptionNameGuard(existingSubscriptionNames)),
        defaultValues: {
            reason: '',
            meterItems: data.meterItems.map((item) => ({
                newPrevReading: item.prevReading,
                newCurrReading: item.currReading,
            })),
            newElectricMeter: null,
            newWaterMeter: null,
            adjustmentItems: data.adjustmentItems.map((item) => ({
                name: item.name,
                amount: item.amount,
                type: item.type,
                markedForDelete: false,
            })),
            newAdjustments: [],
            specialChargeItems: data.specialChargeItems.map((item) => ({
                description: item.description,
                amount: item.amount,
                deleteIntent: 'none' as const,
            })),
            newSpecialCharges: [],
            subscriptionItems: data.subscriptionItems.map((item) => ({
                amount: item.amount,
                deleteIntent: 'none' as const,
            })),
            newSubscriptions: [],
        },
    });

    // สัดส่วนค่าใช้จ่ายของบิลนี้ (snapshot ตอนเปิด dialog ไม่ใช้ค่าที่กำลังแก้ในฟอร์ม เพื่อให้เห็นภาพรวม
    // "บิลปัจจุบันประกอบด้วยอะไรบ้าง" คงที่ระหว่างแก้ไข) — ใช้มูลค่าสัมบูรณ์ต่อหมวดเพื่อเทียบสัดส่วนเท่านั้น
    // ไม่ใช่ source of truth ของยอดสุทธิ (ยอดสุทธิจริงคำนวณที่ backend)
    const breakdown = useMemo(() => {
        const entries = [
            {category: 'BASE_RENT' as const, amount: data.baseRent},
            {category: 'UTILITY' as const, amount: data.meterItems.reduce((sum, item) => sum + item.amount, 0)},
            {category: 'SUBSCRIPTION' as const, amount: data.subscriptionItems.reduce((sum, item) => sum + item.amount, 0)},
            {category: 'SPECIAL_CHARGE' as const, amount: data.specialChargeItems.reduce((sum, item) => sum + item.amount, 0)},
            {category: 'ADJUSTMENT' as const, amount: data.adjustmentItems.reduce((sum, item) => sum + item.amount, 0)},
        ].filter((entry) => entry.amount > 0);
        const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
        return {
            total,
            items: entries.map((entry) => ({
                ...entry,
                ...categoryMeta[entry.category],
                percent: total > 0 ? (entry.amount / total) * 100 : 0,
            })),
        };
    }, [data]);

    const missingElectric = !data.meterItems.some((item) => item.type === 'ELECTRIC');
    const missingWater = !data.meterItems.some((item) => item.type === 'WATER');
    const newElectricMeter = form.watch('newElectricMeter');
    const newWaterMeter = form.watch('newWaterMeter');

    const newAdjustmentsArray = useFieldArray({control: form.control, name: 'newAdjustments'});
    const newSpecialChargesArray = useFieldArray({control: form.control, name: 'newSpecialCharges'});
    const newSubscriptionsArray = useFieldArray({control: form.control, name: 'newSubscriptions'});
    const newSubscriptions = form.watch('newSubscriptions');

    // กลุ่มค่าบริการเสริมที่มีอยู่ (เหมือนการ์ดหน้า Settings) ให้เลือกแทนการพิมพ์ชื่อเอง
    const [subscriptionGroups, setSubscriptionGroups] = useState<RoomSubscriptionGroupOption[]>([]);
    useEffect(() => {
        async function fetchGroups() {
            const res = await roomSubscriptionGroupOptionsAction();
            if (isResponseError(res)) return;
            setSubscriptionGroups(res);
        }

        void fetchGroups();
    }, []);
    // ซ่อนกลุ่มที่ห้องนี้มีอยู่แล้ว และที่แถวใหม่แถวอื่นเลือกไปแล้ว
    const groupOptionsFor = (index: number) => {
        const taken = new Set([
            ...existingSubscriptionNames,
            ...newSubscriptions.filter((_, i) => i !== index).map((item) => item.name),
        ]);
        return subscriptionGroups.filter((group) => !taken.has(group.name));
    };
    const handleSubscriptionSourceChange = (index: number, source: string) => {
        const group = subscriptionGroups.find((option) => option.name === source);
        form.setValue(`newSubscriptions.${index}.source`, source);
        form.setValue(`newSubscriptions.${index}.name`, group?.name ?? '');
        form.setValue(`newSubscriptions.${index}.amount`, group?.amount ?? 0);
    };

    const {isLoading, onSubmit} = useFormAction<EditInvoiceFormValues>(
        async (formData) => invoiceItemReviseAction({
            invoiceId: data.invoiceId,
            reason: formData.reason,
            items: [
                ...data.meterItems.map((item, index) => ({
                    op: 'update' as const,
                    invoiceItemId: item.invoiceItemId,
                    input: {
                        newPrevReading: formData.meterItems[index].newPrevReading,
                        newCurrReading: formData.meterItems[index].newCurrReading,
                    },
                })),
                ...(formData.newElectricMeter ? [{
                    op: 'create' as const,
                    category: 'UTILITY' as const,
                    input: {type: 'ELECTRIC' as const, ...formData.newElectricMeter},
                }] : []),
                ...(formData.newWaterMeter ? [{
                    op: 'create' as const,
                    category: 'UTILITY' as const,
                    input: {type: 'WATER' as const, ...formData.newWaterMeter},
                }] : []),
                ...data.adjustmentItems.map((item, index) => {
                    const formItem = formData.adjustmentItems[index];
                    if (formItem.markedForDelete) {
                        return {op: 'delete' as const, invoiceItemId: item.invoiceItemId};
                    }
                    return {
                        op: 'update' as const,
                        invoiceItemId: item.invoiceItemId,
                        input: {name: formItem.name, amount: formItem.amount, type: formItem.type},
                    };
                }),
                ...formData.newAdjustments.map((item) => ({
                    op: 'create' as const,
                    category: 'ADJUSTMENT' as const,
                    input: {name: item.name, amount: item.amount, type: item.type},
                })),
                ...data.specialChargeItems.map((item, index) => {
                    const formItem = formData.specialChargeItems[index];
                    if (formItem.deleteIntent !== 'none') {
                        return {
                            op: 'delete' as const,
                            invoiceItemId: item.invoiceItemId,
                            intent: formItem.deleteIntent,
                        };
                    }
                    return {
                        op: 'update' as const,
                        invoiceItemId: item.invoiceItemId,
                        input: {description: formItem.description, amount: formItem.amount},
                    };
                }),
                ...formData.newSpecialCharges.map((item) => ({
                    op: 'create' as const,
                    category: 'SPECIAL_CHARGE' as const,
                    input: {description: item.description, amount: item.amount},
                })),
                ...data.subscriptionItems.map((item, index) => {
                    const formItem = formData.subscriptionItems[index];
                    if (formItem.deleteIntent !== 'none') {
                        return {
                            op: 'delete' as const,
                            invoiceItemId: item.invoiceItemId,
                            intent: formItem.deleteIntent,
                        };
                    }
                    return {
                        op: 'update' as const,
                        invoiceItemId: item.invoiceItemId,
                        input: {amount: formItem.amount},
                    };
                }),
                ...formData.newSubscriptions.map((item) => ({
                    op: 'create' as const,
                    category: 'SUBSCRIPTION' as const,
                    input: {name: item.name, amount: item.amount},
                })),
            ],
        }),
        () => {onSuccess(); onClose();},
        'แก้ไขบิลสำเร็จ',
    );

    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>แก้ไขบิล — ห้อง {data.roomNumber}</DialogTitle>
                </DialogHeader>

                {breakdown.total > 0 && (
                    <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                        <p className="text-xs font-medium text-muted-foreground">
                            สัดส่วนค่าใช้จ่ายในบิลนี้ (รวม {formatCurrency(breakdown.total)} บาท)
                        </p>
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                            {breakdown.items.map((item) => (
                                <div
                                    key={item.category}
                                    style={{width: `${item.percent}%`, backgroundColor: item.color}}
                                    title={`${item.label} ${item.percent.toFixed(0)}%`}
                                />
                            ))}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                            {breakdown.items.map((item) => (
                                <div key={item.category} className="flex items-center gap-1.5 text-xs">
                                    <span className="h-2 w-2 shrink-0 rounded-full" style={{backgroundColor: item.color}}/>
                                    <span className="text-muted-foreground">{item.label}</span>
                                    <span className="font-medium text-foreground">{item.percent.toFixed(0)}%</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <form onSubmit={form.handleSubmit((formData) => onSubmit(formData))} className="space-y-4">
                    {(data.meterItems.length > 0 || !!newElectricMeter || !!newWaterMeter) && (
                        <SectionHeader {...categoryMeta.UTILITY}/>
                    )}
                    {data.meterItems.map((item, index) => (
                        <div
                            key={item.invoiceItemId}
                            className="space-y-2 rounded-lg border border-border border-l-4 p-3"
                            style={{borderLeftColor: categoryMeta.UTILITY.color}}
                        >
                            <p className="text-sm font-medium text-foreground">{item.label}</p>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label className="text-sm text-muted-foreground">เลขมิเตอร์เก่า</label>
                                    {/* readOnly ไม่ใช่ disabled — react-hook-form ไม่ส่งค่าของช่อง disabled */}
                                    <Input type="number" step="any" readOnly={item.isFirstReading === false}
                                           className={item.isFirstReading === false ? "bg-muted" : undefined}
                                           {...form.register(`meterItems.${index}.newPrevReading`)}/>
                                    {item.isFirstReading === false && (
                                        <p className="text-xs text-muted-foreground">มาจากเลขของเดือนก่อน — ถ้าผิดให้แก้ที่บิลของเดือนก่อน</p>
                                    )}
                                    {form.formState.errors.meterItems?.[index]?.newPrevReading && (
                                        <p className="text-xs text-destructive">
                                            {form.formState.errors.meterItems[index]?.newPrevReading?.message}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1">
                                    <label className="text-sm text-muted-foreground">เลขมิเตอร์ใหม่</label>
                                    <Input type="number" step="any" {...form.register(`meterItems.${index}.newCurrReading`)}/>
                                    {form.formState.errors.meterItems?.[index]?.newCurrReading && (
                                        <p className="text-xs text-destructive">
                                            {form.formState.errors.meterItems[index]?.newCurrReading?.message}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}

                    {newElectricMeter && (
                        <div
                            className="space-y-2 rounded-lg border border-dashed p-3"
                            style={{borderColor: categoryMeta.UTILITY.color}}
                        >
                            <div className="flex items-center justify-between">
                                <p className="text-sm font-medium text-foreground">ค่าไฟฟ้า (รายการใหม่)</p>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    title="ลบรายการมิเตอร์ใหม่นี้"
                                    onClick={() => form.setValue('newElectricMeter', null)}
                                >
                                    <Trash2 className="h-4 w-4"/>
                                </Button>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label className="text-sm text-muted-foreground">เลขมิเตอร์เก่า</label>
                                    <Input type="number" step="any" placeholder="เลขมิเตอร์เก่า" {...form.register('newElectricMeter.prevReading')}/>
                                    {form.formState.errors.newElectricMeter?.prevReading && (
                                        <p className="text-xs text-destructive">
                                            {form.formState.errors.newElectricMeter.prevReading.message}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1">
                                    <label className="text-sm text-muted-foreground">เลขมิเตอร์ใหม่</label>
                                    <Input type="number" step="any" placeholder="เลขมิเตอร์ใหม่" {...form.register('newElectricMeter.currReading')}/>
                                    {form.formState.errors.newElectricMeter?.currReading && (
                                        <p className="text-xs text-destructive">
                                            {form.formState.errors.newElectricMeter.currReading.message}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                    {missingElectric && !newElectricMeter && (
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full"
                            style={{borderColor: categoryMeta.UTILITY.color, color: categoryMeta.UTILITY.color}}
                            onClick={() => form.setValue('newElectricMeter', {prevReading: 0, currReading: 0})}
                        >
                            <Plus className="mr-2 h-4 w-4"/>
                            เพิ่มค่าไฟฟ้า
                        </Button>
                    )}

                    {newWaterMeter && (
                        <div
                            className="space-y-2 rounded-lg border border-dashed p-3"
                            style={{borderColor: categoryMeta.UTILITY.color}}
                        >
                            <div className="flex items-center justify-between">
                                <p className="text-sm font-medium text-foreground">ค่าน้ำประปา (รายการใหม่)</p>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    title="ลบรายการมิเตอร์ใหม่นี้"
                                    onClick={() => form.setValue('newWaterMeter', null)}
                                >
                                    <Trash2 className="h-4 w-4"/>
                                </Button>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label className="text-sm text-muted-foreground">เลขมิเตอร์เก่า</label>
                                    <Input type="number" step="any" placeholder="เลขมิเตอร์เก่า" {...form.register('newWaterMeter.prevReading')}/>
                                    {form.formState.errors.newWaterMeter?.prevReading && (
                                        <p className="text-xs text-destructive">
                                            {form.formState.errors.newWaterMeter.prevReading.message}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1">
                                    <label className="text-sm text-muted-foreground">เลขมิเตอร์ใหม่</label>
                                    <Input type="number" step="any" placeholder="เลขมิเตอร์ใหม่" {...form.register('newWaterMeter.currReading')}/>
                                    {form.formState.errors.newWaterMeter?.currReading && (
                                        <p className="text-xs text-destructive">
                                            {form.formState.errors.newWaterMeter.currReading.message}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                    {missingWater && !newWaterMeter && (
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full"
                            style={{borderColor: categoryMeta.UTILITY.color, color: categoryMeta.UTILITY.color}}
                            onClick={() => form.setValue('newWaterMeter', {prevReading: 0, currReading: 0})}
                        >
                            <Plus className="mr-2 h-4 w-4"/>
                            เพิ่มค่าน้ำประปา
                        </Button>
                    )}

                    <SectionHeader {...categoryMeta.ADJUSTMENT}/>
                    {data.adjustmentItems.map((item, index) => {
                        const markedForDelete = form.watch(`adjustmentItems.${index}.markedForDelete`);
                        return (
                            <div
                                key={item.invoiceItemId}
                                className={`space-y-2 rounded-lg border border-l-4 p-3 ${markedForDelete ? 'border-destructive/40 bg-destructive/5 opacity-60' : 'border-border'}`}
                                style={markedForDelete ? undefined : {borderLeftColor: categoryMeta.ADJUSTMENT.color}}
                            >
                                <div className="flex items-center justify-between">
                                    <p className="text-sm font-medium text-foreground">รายการส่วนลด/ส่วนเพิ่ม</p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7 text-destructive hover:text-destructive"
                                        onClick={() => form.setValue(`adjustmentItems.${index}.markedForDelete`, !markedForDelete)}
                                    >
                                        <Trash2 className="h-4 w-4"/>
                                    </Button>
                                </div>
                                {markedForDelete ? (
                                    <p className="text-xs text-destructive">รายการนี้จะถูกลบออกจากบิลเมื่อบันทึก</p>
                                ) : (
                                    <>
                                        <Input placeholder="ชื่อรายการ" {...form.register(`adjustmentItems.${index}.name`)}/>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div className="space-y-1">
                                                <Input type="number" step="any" placeholder="จำนวนเงิน" {...form.register(`adjustmentItems.${index}.amount`)}/>
                                                {form.formState.errors.adjustmentItems?.[index]?.amount && (
                                                    <p className="text-xs text-destructive">
                                                        {form.formState.errors.adjustmentItems[index]?.amount?.message}
                                                    </p>
                                                )}
                                            </div>
                                            <Select
                                                defaultValue={item.type}
                                                onValueChange={(value) => form.setValue(`adjustmentItems.${index}.type`, value as 'DISCOUNT' | 'SURCHARGE')}
                                            >
                                                <SelectTrigger className="w-full">
                                                    <SelectValue/>
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="DISCOUNT">ส่วนลด</SelectItem>
                                                    <SelectItem value="SURCHARGE">ส่วนเพิ่ม</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </>
                                )}
                            </div>
                        );
                    })}

                    {newAdjustmentsArray.fields.map((field, index) => (
                        <div
                            key={field.id}
                            className="space-y-2 rounded-lg border border-dashed p-3"
                            style={{borderColor: categoryMeta.ADJUSTMENT.color}}
                        >
                            <div className="flex items-center justify-between">
                                <p className="text-sm font-medium text-foreground">รายการส่วนลด/ส่วนเพิ่มใหม่</p>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    onClick={() => newAdjustmentsArray.remove(index)}
                                >
                                    <Trash2 className="h-4 w-4"/>
                                </Button>
                            </div>
                            <Input placeholder="ชื่อรายการ เช่น ส่วนลดพิเศษ" {...form.register(`newAdjustments.${index}.name`)}/>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Input type="number" step="any" placeholder="จำนวนเงิน" {...form.register(`newAdjustments.${index}.amount`)}/>
                                    {form.formState.errors.newAdjustments?.[index]?.amount && (
                                        <p className="text-xs text-destructive">
                                            {form.formState.errors.newAdjustments[index]?.amount?.message}
                                        </p>
                                    )}
                                </div>
                                <Select
                                    defaultValue="DISCOUNT"
                                    onValueChange={(value) => form.setValue(`newAdjustments.${index}.type`, value as 'DISCOUNT' | 'SURCHARGE')}
                                >
                                    <SelectTrigger className="w-full">
                                        <SelectValue/>
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="DISCOUNT">ส่วนลด</SelectItem>
                                        <SelectItem value="SURCHARGE">ส่วนเพิ่ม</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    ))}

                    <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        style={{borderColor: categoryMeta.ADJUSTMENT.color, color: categoryMeta.ADJUSTMENT.color}}
                        onClick={() => newAdjustmentsArray.append({name: '', amount: 0, type: 'DISCOUNT'})}
                    >
                        <Plus className="mr-2 h-4 w-4"/>
                        เพิ่มรายการส่วนลด/ส่วนเพิ่ม
                    </Button>

                    <SectionHeader {...categoryMeta.SPECIAL_CHARGE}/>
                    {data.specialChargeItems.map((item, index) => {
                        const deleteIntent = form.watch(`specialChargeItems.${index}.deleteIntent`);
                        const toggleIntent = (intent: 'waive' | 'defer') => form.setValue(
                            `specialChargeItems.${index}.deleteIntent`,
                            deleteIntent === intent ? 'none' : intent,
                        );
                        return (
                            <div
                                key={item.invoiceItemId}
                                className={`space-y-2 rounded-lg border border-l-4 p-3 ${deleteIntent !== 'none' ? 'border-destructive/40 bg-destructive/5 opacity-60' : 'border-border'}`}
                                style={deleteIntent === 'none' ? {borderLeftColor: categoryMeta.SPECIAL_CHARGE.color} : undefined}
                            >
                                <div className="flex items-center justify-between">
                                    <p className="text-sm font-medium text-foreground">ค่าใช้จ่ายพิเศษ</p>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className={`h-7 w-7 ${deleteIntent === 'defer' ? 'text-amber-600' : 'text-muted-foreground hover:text-amber-600'}`}
                                            title="เลื่อนไปงวดหน้า"
                                            onClick={() => toggleIntent('defer')}
                                        >
                                            <CalendarClock className="h-4 w-4"/>
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-7 w-7 text-destructive hover:text-destructive"
                                            title="ยกเลิกรายการ"
                                            onClick={() => toggleIntent('waive')}
                                        >
                                            <Trash2 className="h-4 w-4"/>
                                        </Button>
                                    </div>
                                </div>
                                {deleteIntent === 'waive' && (
                                    <p className="text-xs text-destructive">รายการนี้จะถูกยกเลิก ไม่เรียกเก็บเงินเมื่อบันทึก</p>
                                )}
                                {deleteIntent === 'defer' && (
                                    <p className="text-xs text-amber-600">รายการนี้จะถูกเลื่อนไปเรียกเก็บในงวดถัดไป</p>
                                )}
                                {deleteIntent === 'none' && (
                                    <>
                                        <Input placeholder="รายการ" {...form.register(`specialChargeItems.${index}.description`)}/>
                                        <div className="space-y-1">
                                            <Input type="number" step="any" placeholder="จำนวนเงิน" {...form.register(`specialChargeItems.${index}.amount`)}/>
                                            {form.formState.errors.specialChargeItems?.[index]?.amount && (
                                                <p className="text-xs text-destructive">
                                                    {form.formState.errors.specialChargeItems[index]?.amount?.message}
                                                </p>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        );
                    })}

                    {newSpecialChargesArray.fields.map((field, index) => (
                        <div
                            key={field.id}
                            className="space-y-2 rounded-lg border border-dashed p-3"
                            style={{borderColor: categoryMeta.SPECIAL_CHARGE.color}}
                        >
                            <div className="flex items-center justify-between">
                                <p className="text-sm font-medium text-foreground">ค่าใช้จ่ายพิเศษใหม่</p>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    onClick={() => newSpecialChargesArray.remove(index)}
                                >
                                    <Trash2 className="h-4 w-4"/>
                                </Button>
                            </div>
                            <Input placeholder="รายการ เช่น ค่าทำความสะอาด" {...form.register(`newSpecialCharges.${index}.description`)}/>
                            <div className="space-y-1">
                                <Input type="number" step="any" placeholder="จำนวนเงิน" {...form.register(`newSpecialCharges.${index}.amount`)}/>
                                {form.formState.errors.newSpecialCharges?.[index]?.amount && (
                                    <p className="text-xs text-destructive">
                                        {form.formState.errors.newSpecialCharges[index]?.amount?.message}
                                    </p>
                                )}
                            </div>
                        </div>
                    ))}

                    <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        style={{borderColor: categoryMeta.SPECIAL_CHARGE.color, color: categoryMeta.SPECIAL_CHARGE.color}}
                        onClick={() => newSpecialChargesArray.append({description: '', amount: 0})}
                    >
                        <Plus className="mr-2 h-4 w-4"/>
                        เพิ่มค่าใช้จ่ายพิเศษ
                    </Button>

                    <SectionHeader {...categoryMeta.SUBSCRIPTION}/>
                    {data.subscriptionItems.map((item, index) => {
                        const deleteIntent = form.watch(`subscriptionItems.${index}.deleteIntent`);
                        const toggleIntent = (intent: 'removeFromBill' | 'cancelSubscription') => form.setValue(
                            `subscriptionItems.${index}.deleteIntent`,
                            deleteIntent === intent ? 'none' : intent,
                        );
                        return (
                            <div
                                key={item.invoiceItemId}
                                className={`space-y-2 rounded-lg border border-l-4 p-3 ${deleteIntent !== 'none' ? 'border-destructive/40 bg-destructive/5 opacity-60' : 'border-border'}`}
                                style={deleteIntent === 'none' ? {borderLeftColor: categoryMeta.SUBSCRIPTION.color} : undefined}
                            >
                                <div className="flex items-center justify-between">
                                    <p className="text-sm font-medium text-foreground">{item.name}</p>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className={`h-7 w-7 ${deleteIntent === 'removeFromBill' ? 'text-amber-600' : 'text-muted-foreground hover:text-amber-600'}`}
                                            title="ลบแค่บิลนี้ (เดือนหน้ายังเก็บต่อ)"
                                            onClick={() => toggleIntent('removeFromBill')}
                                        >
                                            <Ban className="h-4 w-4"/>
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-7 w-7 text-destructive hover:text-destructive"
                                            title="ยกเลิกบริการถาวร"
                                            onClick={() => toggleIntent('cancelSubscription')}
                                        >
                                            <Trash2 className="h-4 w-4"/>
                                        </Button>
                                    </div>
                                </div>
                                {deleteIntent === 'removeFromBill' && (
                                    <p className="text-xs text-amber-600">รายการนี้จะถูกลบออกจากบิลนี้บิลเดียว เดือนถัดไปยังเรียกเก็บตามปกติ</p>
                                )}
                                {deleteIntent === 'cancelSubscription' && (
                                    <p className="text-xs text-destructive">บริการนี้จะถูกยกเลิกถาวร ไม่เรียกเก็บเงินในเดือนถัดไปอีก</p>
                                )}
                                {deleteIntent === 'none' && (
                                    <div className="space-y-1">
                                        <label className="text-sm text-muted-foreground">ราคา (เฉพาะห้องนี้)</label>
                                        <Input type="number" step="any" placeholder="จำนวนเงิน" {...form.register(`subscriptionItems.${index}.amount`)}/>
                                        {form.formState.errors.subscriptionItems?.[index]?.amount && (
                                            <p className="text-xs text-destructive">
                                                {form.formState.errors.subscriptionItems[index]?.amount?.message}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {newSubscriptionsArray.fields.map((field, index) => {
                        const source = newSubscriptions[index]?.source ?? '';
                        const errors = form.formState.errors.newSubscriptions?.[index];
                        return (
                        <div
                            key={field.id}
                            className="space-y-2 rounded-lg border border-dashed p-3"
                            style={{borderColor: categoryMeta.SUBSCRIPTION.color}}
                        >
                            <div className="flex items-center justify-between">
                                <p className="text-sm font-medium text-foreground">ค่าบริการเสริมรายเดือนใหม่</p>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    onClick={() => newSubscriptionsArray.remove(index)}
                                >
                                    <Trash2 className="h-4 w-4"/>
                                </Button>
                            </div>
                            <div className="space-y-1">
                                <Select value={source} onValueChange={(value) => handleSubscriptionSourceChange(index, value)}>
                                    <SelectTrigger className="w-full" aria-label="เลือกรายการค่าบริการเสริม">
                                        <SelectValue placeholder="เลือกรายการ"/>
                                    </SelectTrigger>
                                    <SelectContent>
                                        {groupOptionsFor(index).map((group) => (
                                            <SelectItem key={group.name} value={group.name}>
                                                {group.name} — {formatCurrency(group.amount)}
                                            </SelectItem>
                                        ))}
                                        <SelectItem value={NEW_SUBSCRIPTION}>รายการใหม่</SelectItem>
                                    </SelectContent>
                                </Select>
                                {errors?.source && (
                                    <p className="text-xs text-destructive">{errors.source.message}</p>
                                )}
                            </div>
                            {source === NEW_SUBSCRIPTION && (
                                <Input placeholder="รายการ เช่น ค่าที่จอดรถ" {...form.register(`newSubscriptions.${index}.name`)}/>
                            )}
                            {errors?.name && (
                                <p className="text-xs text-destructive">{errors.name.message}</p>
                            )}
                            {source !== '' && (
                                <div className="space-y-1">
                                    <label className="text-sm text-muted-foreground">ราคา (เฉพาะห้องนี้)</label>
                                    <Input type="number" step="any" placeholder="จำนวนเงิน" {...form.register(`newSubscriptions.${index}.amount`)}/>
                                    {errors?.amount && (
                                        <p className="text-xs text-destructive">{errors.amount.message}</p>
                                    )}
                                </div>
                            )}
                        </div>
                        );
                    })}

                    <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        style={{borderColor: categoryMeta.SUBSCRIPTION.color, color: categoryMeta.SUBSCRIPTION.color}}
                        onClick={() => newSubscriptionsArray.append({source: '', name: '', amount: 0})}
                    >
                        <Plus className="mr-2 h-4 w-4"/>
                        เพิ่มค่าบริการเสริมรายเดือน
                    </Button>

                    <div className="space-y-1">
                        <label className="text-sm font-medium text-foreground">เหตุผลการแก้ไข</label>
                        <Input {...form.register('reason')} placeholder="เช่น มิเตอร์อ่านผิด แก้ไขให้ตรงจริง"/>
                        {form.formState.errors.reason && (
                            <p className="text-xs text-destructive">{form.formState.errors.reason.message}</p>
                        )}
                    </div>

                    <div className="flex justify-end gap-3">
                        <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>ยกเลิก</Button>
                        <Button type="submit" disabled={isLoading}>
                            {isLoading
                                ? <><span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>กำลังบันทึก...</>
                                : <><Pencil className="mr-2 h-4 w-4"/>บันทึกการแก้ไข</>}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
