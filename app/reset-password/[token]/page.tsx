import Link from "next/link"
import {Building2} from "lucide-react"

import {Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle} from "@/components/ui/card"
import {ResetPasswordForm} from "./reset-password-form"

const Page = async ({params}: { params: Promise<{ token: string }> }) => {
    const {token} = await params;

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
                            ตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ
                        </p>
                    </div>

                    <Card className="border-border/50 shadow-lg">
                        <CardHeader className="space-y-1 pb-4">
                            <CardTitle className="text-xl sm:text-2xl">ตั้งรหัสผ่านใหม่</CardTitle>
                            <CardDescription>
                                กรอกรหัสผ่านใหม่ที่ต้องการใช้เข้าสู่ระบบ
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <ResetPasswordForm token={token}/>
                        </CardContent>
                        <CardFooter className="flex flex-col gap-4 border-t pt-6">
                            <Link
                                href="/signin"
                                className="text-sm font-medium text-primary hover:text-primary/80 transition-colors focus:outline-none focus:underline"
                            >
                                กลับไปหน้าเข้าสู่ระบบ
                            </Link>
                        </CardFooter>
                    </Card>
                </div>
            </main>
        </div>
    )
}
export default Page;
