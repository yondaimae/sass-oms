"use client"

import {useEffect} from "react"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {t} from "i18next"
import {Loader2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form"
import {Input} from "@/components/ui/input"
import {MessageKeyMap} from "@/messages"
import {useFormAction} from "@/hooks/useFormAction"
import {CatalogNameForm, CatalogNameFormSchema} from "@/server/catalog/applications/dto/product.dto"

interface CatalogNameDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    label: string
    placeholder: string
    defaultName?: string
    submit: (name: string) => Promise<unknown>
    onSuccess: () => void
}

// B2 — dialog กรอกชื่อ (เพิ่มแป้ง · แก้ชื่อแป้ง · แก้ชื่อไส้) — กติกาชื่อเดียวกับ server (ตัดช่องว่าง · ห้ามว่าง)
export function CatalogNameDialog({open, onOpenChange, title, label, placeholder, defaultName = "", submit, onSuccess}: CatalogNameDialogProps) {
    const form = useForm<CatalogNameForm>({
        resolver: zodResolver(CatalogNameFormSchema),
        mode: "onBlur",
        defaultValues: {name: defaultName},
    })
    const {isLoading, onSubmit} = useFormAction<CatalogNameForm>(
        ({name}) => submit(name),
        () => {
            onOpenChange(false)
            onSuccess()
        },
        t(MessageKeyMap.content.productPageSaved),
    )

    useEffect(() => {
        if (open) form.reset({name: defaultName})
    }, [open, defaultName, form])

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl sm:w-full">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        <FormField
                            control={form.control}
                            name="name"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>{label}</FormLabel>
                                    <FormControl>
                                        <Input {...field} placeholder={placeholder} autoFocus/>
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />
                        <DialogFooter className="flex-col gap-2 sm:flex-row">
                            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => onOpenChange(false)} disabled={isLoading}>
                                {t(MessageKeyMap.content.productPageCancel)}
                            </Button>
                            <Button type="submit" className="w-full sm:w-auto" disabled={isLoading}>
                                {isLoading && <Loader2 className="mr-1 h-4 w-4 animate-spin"/>}
                                {t(MessageKeyMap.content.productPageSave)}
                            </Button>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    )
}
