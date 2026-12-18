"use client"

import * as React from "react"
import Link from "next/link"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {Building2, Eye, EyeOff, Loader2, Lock, Mail, User} from "lucide-react"

import {Button} from "@/components/ui/button"
import {Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage,} from "@/components/ui/form"
import {SignUpEmailInput, signUpEmailSchema} from "@/server/auth/applications/dto/signup.dto";
import {useFormAction} from "@/hooks/useFormAction";
import {signupEmailAction} from "@/server/auth/infrastructure/actions/signupEmail.action";
import {MessageKeyMap} from "@/messages";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {useRouter} from "next/navigation";

export default function SignUpPage(): React.JSX.Element {
    const [showPassword, setShowPassword] = React.useState<boolean>(false)
    const router = useRouter()
    const form = useForm<SignUpEmailInput>({
        resolver: zodResolver(signUpEmailSchema),
        defaultValues: {
            email: "",
            password: "",
            confirmPassword: "",
            firstName: "",
            lastName: "",
        },
    })

    // APP-19 — กดสมัครไม่ได้ระหว่างที่ช่องยืนยันยังไม่ตรง (server ตรวจซ้ำใน signUpEmailSchema)
    const [password, confirmPassword] = form.watch(["password", "confirmPassword"])
    const isConfirmMismatch = confirmPassword !== "" && confirmPassword !== password

    const {isLoading, onSubmit} = useFormAction<SignUpEmailInput>(
        async (command): Promise<void | ResponseError> => {
            return await signupEmailAction(command)
        },
        () => {
            // C1 — ต้องยืนยันอีเมลก่อนเข้าใช้ — ไปหน้าเช็คอีเมล (docs/feature/auth/email-confirmation-and-trial-block.md)
            const email = form.getValues("email")
            form.reset()
            router.push(`/signup/check-email?email=${encodeURIComponent(email)}`)
        },
        t(MessageKeyMap.success.save)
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
                                <Building2 className="h-6 w-6 text-primary-foreground"/>
                            </div>
                            <span><span style={{color: "#cb0032"}}>CodeNormal</span> <span style={{color: "#00cba9"}}>Dorm</span></span>
                        </Link>
                        <p className="mt-3 text-muted-foreground">
                            สร้างบัญชีเพื่อเริ่มต้นใช้งาน
                        </p>
                    </div>

                    {/* Sign Up card */}
                    <Card className="border-border/50 shadow-lg">
                        <CardHeader className="space-y-1 pb-4">
                            <CardTitle className="text-xl sm:text-2xl">สร้างบัญชี</CardTitle>
                            <CardDescription>
                                กรอกข้อมูลด้านล่างเพื่อสร้างบัญชีของคุณ
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            {/* Email/Password form */}
                            <Form {...form}>
                                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                                    {/* FirstName field */}
                                    <FormField
                                        control={form.control}
                                        name="firstName"
                                        render={({field}) => (
                                            <FormItem>
                                                <FormLabel>ชื่อ</FormLabel>
                                                <FormControl>
                                                    <div className="relative">
                                                        <User
                                                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                                        <Input
                                                            type="text"
                                                            placeholder="สมชาย"
                                                            className="pl-10"
                                                            autoComplete="given-name"
                                                            disabled={isLoading}
                                                            aria-describedby="firstName-error"
                                                            {...field}
                                                        />
                                                    </div>
                                                </FormControl>
                                                <FormMessage id="firstName-error"/>
                                            </FormItem>
                                        )}
                                    />
                                    {/* LastName field */}
                                    <FormField
                                        control={form.control}
                                        name="lastName"
                                        render={({field}) => (
                                            <FormItem>
                                                <FormLabel>นามสกุล</FormLabel>
                                                <FormControl>
                                                    <div className="relative">
                                                        <User
                                                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                                        <Input
                                                            type="text"
                                                            placeholder="ใจดี"
                                                            className="pl-10"
                                                            autoComplete="given-name"
                                                            disabled={isLoading}
                                                            aria-describedby="lastName-error"
                                                            {...field}
                                                        />
                                                    </div>
                                                </FormControl>
                                                <FormMessage id="lastName-error"/>
                                            </FormItem>
                                        )}
                                    />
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
                                                <FormLabel>รหัสผ่าน</FormLabel>
                                                <FormControl>
                                                    <div className="relative">
                                                        <Lock
                                                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                                        <Input
                                                            type={showPassword ? "text" : "password"}
                                                            placeholder="ตั้งรหัสผ่าน"
                                                            className="pl-10 pr-10"
                                                            autoComplete="new-password"
                                                            disabled={isLoading}
                                                            aria-describedby="password-error password-requirements"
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
                                                <p id="password-requirements"
                                                   className="text-xs text-muted-foreground mt-1">
                                                    อย่างน้อย 8 ตัวอักษร มีตัวพิมพ์ใหญ่ 1 ตัว และอักขระพิเศษ 1 ตัว
                                                </p>
                                            </FormItem>
                                        )}
                                    />

                                    {/* Confirm password field (APP-19) */}
                                    <FormField
                                        control={form.control}
                                        name="confirmPassword"
                                        render={({field}) => (
                                            <FormItem>
                                                <FormLabel>ยืนยันรหัสผ่าน</FormLabel>
                                                <FormControl>
                                                    <div className="relative">
                                                        <Lock
                                                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                                        <Input
                                                            type={showPassword ? "text" : "password"}
                                                            placeholder="พิมพ์รหัสผ่านอีกครั้ง"
                                                            className="pl-10"
                                                            autoComplete="new-password"
                                                            disabled={isLoading}
                                                            aria-describedby="confirmPassword-error"
                                                            {...field}
                                                        />
                                                    </div>
                                                </FormControl>
                                                <FormMessage id="confirmPassword-error"/>
                                                {isConfirmMismatch && !form.formState.errors.confirmPassword && (
                                                    <p className="text-sm font-medium text-destructive">
                                                        {t(MessageKeyMap.validate.invalidPasswordAndConfirmPassword)}
                                                    </p>
                                                )}
                                            </FormItem>
                                        )}
                                    />

                                    {/* Submit button */}
                                    <Button
                                        type="submit"
                                        className="w-full mt-6"
                                        size="lg"
                                        disabled={isLoading || isConfirmMismatch}
                                    >
                                        {isLoading ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                                                กำลังสร้างบัญชี...
                                            </>
                                        ) : (
                                            "สร้างบัญชี"
                                        )}
                                    </Button>
                                </form>
                            </Form>
                        </CardContent>
                        <CardFooter className="flex flex-col gap-4 border-t pt-6">
                            <p className="text-center text-sm text-muted-foreground">
                                มีบัญชีอยู่แล้ว?{" "}
                                <Link
                                    href="/login"
                                    className="font-medium text-primary hover:text-primary/80 transition-colors focus:outline-none focus:underline"
                                >
                                    เข้าสู่ระบบ
                                </Link>
                            </p>
                        </CardFooter>
                    </Card>

                    {/* Footer text */}
                    <p className="mt-8 text-center text-xs text-muted-foreground">
                        การสร้างบัญชีถือว่าคุณยอมรับ{" "}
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
