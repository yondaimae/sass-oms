import type {z} from "zod";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Banknote, DoorOpen, Loader2, Lock, ReceiptText, Search} from "lucide-react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import * as React from "react";
import {useMemo, useState} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {
    RoomSubscriptionGroupCommand,
    RoomSubscriptionGroupSchema,
    RoomSubscriptionGroupUpdateCommand,
    RoomSubscriptionGroupUpdateSchema
} from "@/server/billing/applications/dto/roomSubscription.dto";
import {
    roomSubscriptionGroupCreateAction
} from "@/server/billing/infrastructure/actions/roomSubscriptionGroupCreate.action";
import {
    roomSubscriptionGroupUpdateAction
} from "@/server/billing/infrastructure/actions/roomSubscriptionGroupUpdate.action";
import {Switch} from "@/components/ui/switch";
import {Checkbox} from "@/components/ui/checkbox";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";

export interface RoomSubscriptionFormProps {
    onSuccess: () => void,
    defaultValues?: Partial<RoomSubscriptionGroupCommand>,
    mode: "add" | "edit",
    rooms: RoomCommand[],
    // true เมื่อมีสมาชิกห้องใดในกลุ่มนี้ถูก invoice ไปแล้ว (whole-group lock, ไม่ใช่รายห้อง) — เฉพาะ mode "edit"
    // ดู docs/feature/billing/room-subscription-group-by-name.md ข้อ 4
    isLocked?: boolean,
}

const RoomSubscriptionForm = ({onSuccess, defaultValues, mode, rooms, isLocked}: RoomSubscriptionFormProps) => {
    const locked = mode === 'edit' && !!isLocked;
    const [roomSearch, setRoomSearch] = useState("");
    const filteredRooms = useMemo(() => {
        const keyword = roomSearch.trim().toLowerCase();
        return keyword.length === 0
            ? rooms
            : rooms.filter((room) => room.name.toLowerCase().includes(keyword));
    }, [rooms, roomSearch]);
    const form = useForm<z.input<typeof RoomSubscriptionGroupSchema>, unknown, RoomSubscriptionGroupCommand>({
        resolver: zodResolver(mode === 'add' ? RoomSubscriptionGroupSchema : RoomSubscriptionGroupUpdateSchema),
        defaultValues: {
            name: "",
            amount: 0,
            isActive: true,
            roomIds: [],
            ...defaultValues,
        },
    });
    const {isLoading, onSubmit} = useFormAction<RoomSubscriptionGroupCommand>(
        async (command): Promise<void | ResponseError> => {
            return mode === 'add'
                ? await roomSubscriptionGroupCreateAction(command)
                : await roomSubscriptionGroupUpdateAction(command as RoomSubscriptionGroupUpdateCommand);
        },
        () => {
            form.reset();
            onSuccess();
            void warnIfDraftBill();
        },
        t(MessageKeyMap.success.save)
    );
    const handleError = (error: unknown) => {
        console.log('error:', error);
    };

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, handleError)} className="space-y-4">
                {locked && (
                    <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"/>
                        <span>
                            มีห้องในกลุ่มนี้ที่ออกบิลไปแล้ว ไม่สามารถแก้ไขได้ กรุณาแก้ไขผ่านหน้าบิล (แก้ไขบิล) แทน
                        </span>
                    </div>
                )}
                <FormField
                    control={form.control}
                    name="name"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>รายการ</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <ReceiptText
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        type="text"
                                        placeholder="เช่น ค่าที่จอดรถ"
                                        className="pl-10"
                                        autoComplete="off"
                                        disabled={isLoading || locked}
                                        aria-describedby="name-error"
                                        autoFocus
                                        {...field}
                                    />
                                </div>
                            </FormControl>
                            <FormMessage id="name-error"/>
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="amount"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ราคา</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <Banknote
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        id="amount"
                                        type="number"
                                        placeholder="เช่น 500"
                                        className="pl-10"
                                        autoComplete="off"
                                        disabled={isLoading || locked}
                                        aria-describedby="amount-error"
                                        {...field}
                                    />
                                </div>
                            </FormControl>
                            <FormMessage id="amount-error"/>
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="roomIds"
                    render={({field}) => {
                        const current: string[] = field.value ?? [];
                        // "เลือกทั้งหมด" ทำงานกับเฉพาะห้องที่กรองแล้ว (visible) เท่านั้น — ไม่แตะห้องที่ถูกซ่อนอยู่
                        // นอก keyword ค้นหา เพื่อไม่ให้ค่าที่เลือกไว้ก่อนหน้าหายไปโดยไม่ตั้งใจ
                        const filteredIds = filteredRooms.map((room) => room.id as string);
                        const allChecked = filteredIds.length > 0 && filteredIds.every((id) => current.includes(id));
                        const someChecked = !allChecked && filteredIds.some((id) => current.includes(id));
                        return (
                            <FormItem>
                                <FormLabel>ห้องพัก</FormLabel>
                                <FormControl>
                                    <div className="rounded-lg border">
                                        <div className="border-b p-2">
                                            <div className="relative">
                                                <Search
                                                    className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                                <Input
                                                    type="text"
                                                    placeholder="ค้นหาห้อง..."
                                                    className="h-8 pl-8"
                                                    autoComplete="off"
                                                    disabled={isLoading || locked || rooms.length === 0}
                                                    value={roomSearch}
                                                    onChange={(e) => setRoomSearch(e.target.value)}
                                                />
                                            </div>
                                        </div>
                                        <label
                                            className="flex items-center gap-2 border-b px-3 py-2 text-sm font-medium">
                                            <Checkbox
                                                checked={allChecked ? true : someChecked ? "indeterminate" : false}
                                                disabled={isLoading || locked || filteredIds.length === 0}
                                                onCheckedChange={(value) => {
                                                    field.onChange(
                                                        value
                                                            ? Array.from(new Set([...current, ...filteredIds]))
                                                            : current.filter((id) => !filteredIds.includes(id))
                                                    );
                                                }}
                                            />
                                            เลือกทั้งหมด ({current.length}/{rooms.length})
                                        </label>
                                        {/* max-h แบบตายตัว (ไม่ใช่ flex-1) — สูงเท่าเนื้อหาจริงตอนห้องน้อย, cap +
                                        scroll เองตอนห้องเยอะ ไม่ดึง modal ทั้งใบให้ต้อง overflow-scroll ตามไปด้วย
                                        (ดู FormDialog) */}
                                        <div className="max-h-56 space-y-1 overflow-y-auto overscroll-contain p-3">
                                            {rooms.length === 0 && (
                                                <p className="text-sm text-muted-foreground">ไม่มีห้องพักในระบบ</p>
                                            )}
                                            {rooms.length > 0 && filteredRooms.length === 0 && (
                                                <p className="text-sm text-muted-foreground">ไม่พบห้องที่ค้นหา</p>
                                            )}
                                            {filteredRooms.map((room) => {
                                                const checked = current.includes(room.id as string);
                                                return (
                                                    <label
                                                        key={room.id}
                                                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                                                    >
                                                        <Checkbox
                                                            checked={checked}
                                                            disabled={isLoading || locked}
                                                            onCheckedChange={(value) => {
                                                                field.onChange(
                                                                    value
                                                                        ? [...current, room.id as string]
                                                                        : current.filter((id) => id !== room.id)
                                                                );
                                                            }}
                                                        />
                                                        <DoorOpen className="h-4 w-4 text-muted-foreground"/>
                                                        ห้อง {room.name}
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </FormControl>
                                {mode === 'edit' && (
                                    <FormDescription>
                                        ถอดติ๊กออกให้หมดทุกห้องแล้วบันทึก เพื่อลบรายการนี้ออกจากทุกห้อง
                                    </FormDescription>
                                )}
                                <FormMessage/>
                            </FormItem>
                        );
                    }}
                />
                <FormField
                    control={form.control}
                    name="isActive"
                    render={({field}) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                                <FormLabel className="text-base">สถานะการเรียกเก็บ</FormLabel>
                                <FormDescription>เปิดใช้งานรายการนี้กับห้องที่เลือก</FormDescription>
                            </div>
                            <FormControl>
                                <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    disabled={isLoading || locked}
                                />
                            </FormControl>
                        </FormItem>
                    )}
                />
                <Button
                    type="submit"
                    className="w-full mt-6"
                    size="lg"
                    disabled={isLoading || locked || (mode === 'add' && rooms.length === 0)}
                >
                    {isLoading ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                            กำลังบันทึก...
                        </>
                    ) : (
                        <>
                            <DoorOpen className="mr-2 h-4 w-4"/>
                            บันทึก
                        </>
                    )}
                </Button>
            </form>
        </Form>
    );
};
export default RoomSubscriptionForm;
