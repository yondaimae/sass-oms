"use client"

import * as React from "react"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {Eye, EyeOff, KeyRound, Loader2} from "lucide-react"
import {useRouter} from "next/navigation"

import {Button} from "@/components/ui/button"
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form"
import {Input} from "@/components/ui/input"
import {useFormAction} from "@/hooks/useFormAction"
import {ResponseError} from "@/server/share/dto/share.dto"
import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {ResetPasswordCommand, resetPasswordSchema} from "@/server/auth/applications/dto/resetPassword.dto"
import {resetPasswordAction} from "@/server/auth/infrastructure/actions/resetPassword.action"

export function ResetPasswordForm({token}: { token: string }) {
    const [showNewPassword, setShowNewPassword] = React.useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
    const router = useRouter()

    const defaultValues: ResetPasswordCommand = {token, newPassword: "", confirmPassword: ""}

    const form = useForm<ResetPasswordCommand>({
        resolver: zodResolver(resetPasswordSchema),
        defaultValues,
    })

    const {isLoading, onSubmit} = useFormAction<ResetPasswordCommand>(
        async (command): Promise<void | ResponseError> => {
            return await resetPasswordAction(command)
        },
        () => router.push("/signin"),
        t(MessageKeyMap.success.resetPasswordFromEmail),
    );

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <FormField
                    control={form.control}
                    name="newPassword"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>รหัสผ่านใหม่</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <Input
                                        type={showNewPassword ? "text" : "password"}
                                        disabled={isLoading}
                                        className="pr-10"
                                        {...field}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowNewPassword(!showNewPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        aria-label={showNewPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                                    >
                                        {showNewPassword ? <EyeOff className="h-4 w-4"/> : <Eye className="h-4 w-4"/>}
                                    </button>
                                </div>
                            </FormControl>
                            <p className="text-xs text-muted-foreground">อย่างน้อย 8 ตัวอักษร ไม่เกิน 32 ตัวอักษร</p>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                <FormField
                    control={form.control}
                    name="confirmPassword"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ยืนยันรหัสผ่านใหม่</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <Input
                                        type={showConfirmPassword ? "text" : "password"}
                                        disabled={isLoading}
                                        className="pr-10"
                                        {...field}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        aria-label={showConfirmPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                                    >
                                        {showConfirmPassword ? <EyeOff className="h-4 w-4"/> :
                                            <Eye className="h-4 w-4"/>}
                                    </button>
                                </div>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                <Button type="submit" disabled={isLoading} className="w-full">
                    {isLoading ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                            กำลังตั้งรหัสผ่าน...
                        </>
                    ) : (
                        <>
                            <KeyRound className="mr-2 h-4 w-4"/>
                            ตั้งรหัสผ่านใหม่
                        </>
                    )}
                </Button>
            </form>
        </Form>
    )
}
