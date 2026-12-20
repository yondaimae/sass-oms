"use client"

import {useEffect} from "react"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {t} from "i18next"
import {Loader2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form"
import {Input} from "@/components/ui/input"
import {MessageKeyMap} from "@/messages"
import {useFormAction} from "@/hooks/useFormAction"
import {IResponsePackType, PackTypeForm, PackTypeFormSchema} from "@/server/catalog/applications/dto/packType.dto"
import {packTypeCreateAction} from "@/server/catalog/infrastructure/actions/packTypeCreate.action"
import {packTypeUpdateAction} from "@/server/catalog/infrastructure/actions/packTypeUpdate.action"

const text = MessageKeyMap.content

interface PackTypeDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    packType: IResponsePackType | null // null = เพิ่มใหม่
    onSuccess: () => void
}

// B3 — เพิ่ม/แก้แพ็ก (ชื่อ + ใส่ได้กี่ลูก) — กติกาเดียวกับ server (ชื่อตัดช่องว่าง/ห้ามว่าง · จำนวนเต็ม 1..1000)
export function PackTypeDialog({open, onOpenChange, packType, onSuccess}: PackTypeDialogProps) {
    const form = useForm<PackTypeForm>({
        resolver: zodResolver(PackTypeFormSchema),
        mode: "onBlur",
        defaultValues: {name: "", ballCount: ""},
    })
    const {isLoading, onSubmit} = useFormAction<PackTypeForm>(
        (values) => {
            const {name, ballCount} = PackTypeFormSchema.parse(values)
            return packType ? packTypeUpdateAction({id: packType.id, name, ballCount}) : packTypeCreateAction({name, ballCount})
        },
        () => {
            onOpenChange(false)
            onSuccess()
        },
        t(text.productPageSaved),
    )

    useEffect(() => {
        if (open) form.reset({name: packType?.name ?? "", ballCount: packType ? String(packType.ballCount) : ""})
    }, [open, packType, form])

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl sm:w-full">
                <DialogHeader>
                    <DialogTitle>{packType ? t(text.packTypePageEditTitle) : t(text.packTypePageAddTitle)}</DialogTitle>
                    {packType && <DialogDescription>{t(text.packTypePageChangeHint)}</DialogDescription>}
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        <FormField
                            control={form.control}
                            name="name"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>{t(text.packTypePageName)}</FormLabel>
                                    <FormControl>
                                        <Input {...field} placeholder={t(text.packTypePageNamePlaceholder)} autoFocus/>
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="ballCount"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>{t(text.packTypePageBallCount)}</FormLabel>
                                    <FormControl>
                                        <Input {...field} value={String(field.value ?? "")} type="number" inputMode="numeric" min={1}
                                               placeholder={t(text.packTypePageBallCountPlaceholder)}/>
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />
                        <DialogFooter className="flex-col gap-2 sm:flex-row">
                            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => onOpenChange(false)} disabled={isLoading}>
                                {t(text.productPageCancel)}
                            </Button>
                            <Button type="submit" className="w-full sm:w-auto" disabled={isLoading}>
                                {isLoading && <Loader2 className="mr-1 h-4 w-4 animate-spin"/>}
                                {t(text.productPageSave)}
                            </Button>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    )
}
