"use client"

import * as React from "react"
import Link from "next/link"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {Building2, Loader2, Mail, MailCheck} from "lucide-react"

import {Button} from "@/components/ui/button"
import {Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage,} from "@/components/ui/form"
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {ForgotPasswordCommand, forgotPasswordSchema} from "@/server/auth/applications/dto/forgotPassword.dto";
import {forgotPasswordAction} from "@/server/auth/infrastructure/actions/forgotPassword.action";

export default function ForgotPasswordPage(): React.JSX.Element {
    const [submitted, setSubmitted] = React.useState<boolean>(false)

    const form = useForm<ForgotPasswordCommand>({
        resolver: zodResolver(forgotPasswordSchema),
        defaultValues: {
            email: "",
        },
    })

    const {isLoading, onSubmit} = useFormAction<ForgotPasswordCommand>(
        async (command): Promise<void | ResponseError> => {
            return await forgotPasswordAction(command)
        },
        () => setSubmitted(true),
        t(MessageKeyMap.success.sendEmailForgotPassword),
    );

    return (
        <div className="flex min-h-screen flex-col bg-background">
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

            <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
                <div className="w-full max-w-md">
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
                            รีเซ็ตรหัสผ่านสำหรับบัญชีของคุณ
                        </p>
                    </div>

                    <Card className="border-border/50 shadow-lg">
                        {submitted ? (
                            <>
                                <CardHeader className="space-y-1 pb-4">
                                    <div className="flex items-center gap-2">
                                        <MailCheck className="h-5 w-5 text-primary"/>
                                        <CardTitle className="text-xl sm:text-2xl">ตรวจสอบอีเมลของคุณ</CardTitle>
                                    </div>
                                    <CardDescription>
                                        หากอีเมลนี้มีอยู่ในระบบ เราได้ส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปให้แล้ว
                                        กรุณาตรวจสอบกล่องจดหมายของคุณ
                                    </CardDescription>
                                </CardHeader>
                                <CardFooter className="flex flex-col gap-4 border-t pt-6">
                                    <Link
                                        href="/signin"
                                        className="text-sm font-medium text-primary hover:text-primary/80 transition-colors focus:outline-none focus:underline"
                                    >
                                        กลับไปหน้าเข้าสู่ระบบ
                                    </Link>
                                </CardFooter>
                            </>
                        ) : (
                            <>
                                <CardHeader className="space-y-1 pb-4">
                                    <CardTitle className="text-xl sm:text-2xl">ลืมรหัสผ่าน?</CardTitle>
                                    <CardDescription>
                                        กรอกอีเมลที่ใช้สมัครสมาชิก เราจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปให้คุณ
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Form {...form}>
                                        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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

                                            <Button
                                                type="submit"
                                                className="w-full mt-6"
                                                size="lg"
                                                disabled={isLoading}
                                            >
                                                {isLoading ? (
                                                    <>
                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                                                        กำลังส่ง...
                                                    </>
                                                ) : (
                                                    "ส่งลิงก์รีเซ็ตรหัสผ่าน"
                                                )}
                                            </Button>
                                        </form>
                                    </Form>
                                </CardContent>
                                <CardFooter className="flex flex-col gap-4 border-t pt-6">
                                    <Link
                                        href="/signin"
                                        className="text-sm font-medium text-primary hover:text-primary/80 transition-colors focus:outline-none focus:underline"
                                    >
                                        กลับไปหน้าเข้าสู่ระบบ
                                    </Link>
                                </CardFooter>
                            </>
                        )}
                    </Card>
                </div>
            </main>
        </div>
    )
}
