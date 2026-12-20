"use client"

import * as React from "react"
import Link from "next/link"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {Eye, EyeOff, Loader2, Lock, Mail, Store} from "lucide-react"
import {PRODUCT} from "@/server/share/config/product"

import {Button} from "@/components/ui/button"
import {Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage,} from "@/components/ui/form"
import {useFormAction} from "@/hooks/useFormAction";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {ResendVerificationForm} from "@/components/auth/resend-verification-form";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {SignInEmailCommand, signInEmailSchema} from "@/server/auth/applications/dto/signIn.dto";
import {signInEmailAction} from "@/server/auth/infrastructure/actions/signInEmail.action";
import {useRouter} from "next/navigation";


export default function LoginPage(): React.JSX.Element {
    const [showPassword, setShowPassword] = React.useState<boolean>(false)
    const router = useRouter()

    const form = useForm<SignInEmailCommand>({
        resolver: zodResolver(signInEmailSchema),
        defaultValues: {
            email: "",
            password: "",
        },
    })

    // C1 — login ก่อนยืนยันอีเมล: แสดงปุ่มส่งอีเมลยืนยันอีกครั้ง (docs/feature/auth/email-confirmation-and-trial-block.md)
    const [unconfirmedEmail, setUnconfirmedEmail] = React.useState<string | null>(null)

    const {isLoading, onSubmit} = useFormAction<SignInEmailCommand>(
        async (command): Promise<void | ResponseError> => {
            const res = await signInEmailAction(command)
            setUnconfirmedEmail(isResponseError(res) && res.code === 'error.auth.emailNotConfirmed' ? command.email : null)
            return res
        },
        () => {
            form.reset()
            router.push("/")
        },
        t(MessageKeyMap.success.signIn),
        false
    );

    return (
        <div className="flex min-h-screen flex-col bg-background">
            {/* Background pattern */}
            <div className="absolute inset-0 -z-10 overflow-hidden">
                <div
                    className="absolute -top-1/2 -right-1/2 h-[800px] w-[800px] rounded-full opacity-20"
                    style={{background: "radial-gradient(circle, var(--primary-light) 0%, transparent 70%)"}}
                />
                <div
                    className="absolute -bottom-1/2 -left-1/2 h-[600px] w-[600px] rounded-full opacity-15"
                    style={{background: "radial-gradient(circle, var(--accent-teal-light) 0%, transparent 70%)"}}
                />
            </div>

            {/* Main content */}
            <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
                <div className="w-full max-w-md">
                    {/* Logo and branding */}
                    <div className="mb-8 text-center">
                        <Link
                            href="/"
                            className="inline-flex items-center gap-2 text-2xl font-bold text-foreground transition-colors hover:text-primary"
                        >
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
                                <Store className="h-6 w-6 text-primary-foreground"/>
                            </div>
                            <span>{PRODUCT.name}</span>
                        </Link>
                        <p className="mt-3 text-muted-foreground">
                            เข้าสู่ระบบเพื่อจัดการร้านของคุณ
                        </p>
                    </div>

                    {/* Login card */}
                    <Card className="border-border/50 shadow-lg">
                        <CardHeader className="space-y-1 pb-4">
                            <CardTitle className="text-xl sm:text-2xl">ยินดีต้อนรับกลับ</CardTitle>
                            <CardDescription>
                                กรอกข้อมูลเข้าสู่ระบบเพื่อเข้าใช้งานบัญชีของคุณ
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Form {...form}>
                                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                                    {/* Email field */}
                                    <FormField
                                        control={form.control}
                                        name="email"
                                        render={({field}) => (
                                            <FormItem>
                                                <FormLabel>อีเมล</FormLabel>
                                                <FormControl>
                                                    <div className="relative">
                                                        <Mail
                                                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                                        <Input
                                                            type="email"
                                                            placeholder="you@example.com"
                                                            className="pl-10"
                                                            autoComplete="email"
                                                            disabled={isLoading}
                                                            aria-describedby="email-error"
                                                            {...field}
                                                        />
                                                    </div>
                                                </FormControl>
                                                <FormMessage id="email-error"/>
                                            </FormItem>
                                        )}
                                    />

                                    {/* Password field */}
                                    <FormField
                                        control={form.control}
                                        name="password"
                                        render={({field}) => (
                                            <FormItem>
                                                <div className="flex items-center justify-between">
                                                    <FormLabel>รหัสผ่าน</FormLabel>
                                                    <Link
                                                        href="/forgot-password"
                                                        className="text-sm font-medium text-primary hover:text-primary/80 transition-colors focus:outline-none focus:underline"
                                                        tabIndex={isLoading ? -1 : 0}
                                                    >
                                                        ลืมรหัสผ่าน?
                                                    </Link>
                                                </div>
                                                <FormControl>
                                                    <div className="relative">
                                                        <Lock
                                                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                                        <Input
                                                            type={showPassword ? "text" : "password"}
                                                            placeholder="กรอกรหัสผ่านของคุณ"
                                                            className="pl-10 pr-10"
                                                            autoComplete="current-password"
                                                            disabled={isLoading}
                                                            aria-describedby="password-error"
                                                            {...field}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowPassword(!showPassword)}
                                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:text-foreground"
                                                            tabIndex={isLoading ? -1 : 0}
                                                            aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                                                            disabled={isLoading}
                                                        >
                                                            {showPassword ? (
                                                                <EyeOff className="h-4 w-4"/>
                                                            ) : (
                                                                <Eye className="h-4 w-4"/>
                                                            )}
                                                        </button>
                                                    </div>
                                                </FormControl>
                                                <FormMessage id="password-error"/>
                                            </FormItem>
                                        )}
                                    />

                                    {/* Submit button */}
                                    <Button
                                        type="submit"
                                        className="w-full mt-6"
                                        size="lg"
                                        disabled={isLoading}
                                    >
                                        {isLoading ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                                                กำลังเข้าสู่ระบบ...
                                            </>
                                        ) : (
                                            "เข้าสู่ระบบ"
                                        )}
                                    </Button>
                                </form>
                            </Form>
                            {unconfirmedEmail && (
                                <div className="mt-4 space-y-2 rounded-lg border border-border bg-muted/40 p-3">
                                    <p className="text-sm text-muted-foreground">
                                        ยังไม่ได้รับอีเมลยืนยัน? เราส่งให้ <span className="font-medium text-foreground">{unconfirmedEmail}</span> อีกครั้งได้
                                    </p>
                                    <ResendVerificationForm defaultEmail={unconfirmedEmail}/>
                                </div>
                            )}
                        </CardContent>
                        {/* B1 — ร้านเดียวปิดการสมัคร พนักงานเข้าทางคำเชิญ (PRODUCT.signupEnabled) */}
                        {PRODUCT.signupEnabled && (
                            <CardFooter className="flex flex-col gap-4 border-t pt-6">
                                <p className="text-center text-sm text-muted-foreground">
                                    ยังไม่มีบัญชี?{" "}
                                    <Link
                                        href="/signup"
                                        className="font-medium text-primary hover:text-primary/80 transition-colors focus:outline-none focus:underline"
                                    >
                                        สร้างบัญชี
                                    </Link>
                                </p>
                            </CardFooter>
                        )}
                    </Card>

                    {/* Footer text */}
                    <p className="mt-8 text-center text-xs text-muted-foreground">
                        การเข้าสู่ระบบถือว่าคุณยอมรับ{" "}
                        <Link href="/terms" className="underline hover:text-foreground transition-colors">
                            ข้อกำหนดการให้บริการ
                        </Link>{" "}
                        และ{" "}
                        <Link href="/privacy" className="underline hover:text-foreground transition-colors">
                            นโยบายความเป็นส่วนตัว
                        </Link>
                    </p>
                </div>
            </main>
        </div>
    )
}
