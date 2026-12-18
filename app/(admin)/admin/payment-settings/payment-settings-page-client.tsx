"use client"

import {useRouter} from "next/navigation"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {t} from "i18next"
import {Loader2} from "lucide-react"
import {MessageKeyMap} from "@/messages"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Textarea} from "@/components/ui/textarea"
import {Card, CardContent} from "@/components/ui/card"
import {Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form"
import {useFormAction} from "@/hooks/useFormAction"
import {adminPlatformPaymentSettingUpdateAction} from "@/server/platformAdmin/infrastructure/actions/adminPlatformPaymentSettingUpdate.action"
import {
    PlatformPaymentSettingUpdateInput,
    PlatformPaymentSettingUpdateSchema,
} from "@/server/platformAdmin/applications/dto/platformPaymentSetting.dto"
import type {PlatformPaymentSetting} from "@/server/platformAdmin/domain/repositories/platformPaymentSetting.repository"

interface PaymentSettingsPageClientProps {
    initialSetting: PlatformPaymentSetting | null
    loadError?: string
}

type FieldConfig = { name: keyof PlatformPaymentSettingUpdateInput; label: string; hint?: string; placeholder?: string; multiline?: boolean }

// ข้อมูลผู้ขายบนใบเสร็จรับเงิน (D1/D5) docs/feature/tenant/plan-purchase-receipt.md
const SELLER_FIELDS: FieldConfig[] = [
    {name: "sellerBrandName", label: MessageKeyMap.content.paymentSettingSellerBrand, placeholder: "CodeNormal"},
    {name: "sellerLegalName", label: MessageKeyMap.content.paymentSettingSellerLegalName},
    {name: "sellerAddress", label: MessageKeyMap.content.paymentSettingSellerAddress, multiline: true},
    {name: "sellerEmail", label: MessageKeyMap.content.paymentSettingSellerEmail},
    {name: "sellerLineId", label: MessageKeyMap.content.paymentSettingSellerLineId, hint: MessageKeyMap.content.paymentSettingSellerLineIdHint, placeholder: "@codenormal"},
]

const FIELDS: FieldConfig[] = [
    {name: "bankName", label: MessageKeyMap.content.paymentChannelBank},
    {name: "accountName", label: MessageKeyMap.content.paymentChannelAccountName},
    {name: "accountNumber", label: MessageKeyMap.content.paymentChannelAccountNumber},
    {name: "promptPayId", label: MessageKeyMap.content.paymentSettingPromptPay, hint: MessageKeyMap.content.paymentSettingPromptPayHint},
    {name: "lineOaUrl", label: MessageKeyMap.content.paymentSettingLineOa, hint: MessageKeyMap.content.paymentSettingLineOaHint, placeholder: "https://lin.ee/..."},
]

export function PaymentSettingsPageClient({initialSetting, loadError}: PaymentSettingsPageClientProps) {
    const router = useRouter()
    const form = useForm<PlatformPaymentSettingUpdateInput>({
        resolver: zodResolver(PlatformPaymentSettingUpdateSchema),
        mode: "onBlur",
        defaultValues: {
            accountName: initialSetting?.accountName ?? "",
            bankName: initialSetting?.bankName ?? "",
            accountNumber: initialSetting?.accountNumber ?? "",
            promptPayId: initialSetting?.promptPayId ?? "",
            lineOaUrl: initialSetting?.lineOaUrl ?? "",
            sellerBrandName: initialSetting?.sellerBrandName ?? "",
            sellerLegalName: initialSetting?.sellerLegalName ?? "",
            sellerAddress: initialSetting?.sellerAddress ?? "",
            sellerEmail: initialSetting?.sellerEmail ?? "",
            sellerLineId: initialSetting?.sellerLineId ?? "",
        },
    })
    const {isLoading, onSubmit} = useFormAction<PlatformPaymentSettingUpdateInput>(
        (command) => adminPlatformPaymentSettingUpdateAction(command),
        () => router.refresh(),
        t(MessageKeyMap.success.save),
    )

    const renderField = (item: FieldConfig) => (
        <FormField
            key={item.name}
            control={form.control}
            name={item.name}
            render={({field}) => (
                <FormItem>
                    <FormLabel>{t(item.label)}</FormLabel>
                    <FormControl>
                        {item.multiline
                            ? <Textarea {...field} rows={3} placeholder={item.placeholder} disabled={isLoading}/>
                            : <Input {...field} placeholder={item.placeholder} disabled={isLoading}/>}
                    </FormControl>
                    {item.hint && <FormDescription>{t(item.hint)}</FormDescription>}
                    <FormMessage/>
                </FormItem>
            )}
        />
    )

    return (
        <div className="space-y-4">
            <div>
                <h1 className="text-2xl font-bold text-foreground">{t(MessageKeyMap.content.paymentSettingTitle)}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t(MessageKeyMap.content.paymentSettingDescription)}</p>
            </div>
            {loadError && <p className="text-sm text-destructive">{loadError}</p>}
            <Card>
                <CardContent className="pt-6">
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-xl space-y-4">
                            {FIELDS.map(renderField)}
                            <div className="space-y-1 border-t border-border pt-4">
                                <h2 className="text-base font-semibold text-foreground">{t(MessageKeyMap.content.paymentSettingSellerTitle)}</h2>
                                <p className="text-sm text-muted-foreground">{t(MessageKeyMap.content.paymentSettingSellerDescription)}</p>
                            </div>
                            {SELLER_FIELDS.map(renderField)}
                            <Button type="submit" disabled={isLoading || !!loadError}>
                                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                                {t(MessageKeyMap.content.paymentSettingSave)}
                            </Button>
                        </form>
                    </Form>
                </CardContent>
            </Card>
        </div>
    )
}
