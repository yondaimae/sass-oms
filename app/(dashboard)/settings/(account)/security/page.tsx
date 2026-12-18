"use client"

import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card"
import PasswordChangeForm from "@/components/settings/password-change-form"

export default function SettingsSecurityPage() {
    return (
        <Card>
            <CardHeader>
                <CardTitle>เปลี่ยนรหัสผ่าน</CardTitle>
                <CardDescription>
                    อัปเดตรหัสผ่านเพื่อความปลอดภัยของบัญชีคุณ
                </CardDescription>
            </CardHeader>
            <CardContent>
                <PasswordChangeForm/>
            </CardContent>
        </Card>
    )
}
