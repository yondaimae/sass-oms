"use client"

import {useMemo} from "react"
import {useRouter} from "next/navigation"
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card"
import {ProfileUpdateCommand} from "@/server/users/applications/dto/profile.dto"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"
import ProfileInfoForm from "@/components/settings/profileInfoForm"

export default function SettingsProfilePage() {
    const router = useRouter()
    const {profile} = useDashboardProfile()

    // ต้อง useMemo ตรงนี้ — profile จาก context เป็น object เดิม (memo แล้วใน DashboardProfileProvider)
    // แต่ literal นี้เองจะได้ reference ใหม่ทุก render ถ้าไม่ memo ก็จะทำให้ ProfileInfoForm เห็นว่า
    // defaultValues เปลี่ยน แล้วเรียก form.reset() ทิ้งข้อมูลที่ user กำลังพิมพ์อยู่โดยไม่จำเป็น
    const profileData: ProfileUpdateCommand | undefined = useMemo(() => profile ? {
        firstName: profile.firstName,
        lastName: profile.lastName,
        phone: profile.phone ?? "",
        avatarPath: profile.avatarPath,
        avatarBucket: profile.avatarBucket,
    } : undefined, [profile]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>ข้อมูลโปรไฟล์</CardTitle>
                <CardDescription>
                    อัปเดตข้อมูลส่วนตัวและข้อมูลติดต่อของคุณ
                </CardDescription>
            </CardHeader>
            <CardContent>
                <ProfileInfoForm
                    email={profile?.email}
                    defaultValues={profileData}
                    currentAvatarUrl={profile?.avatarUrl}
                    onSuccess={() => router.refresh()}
                />
            </CardContent>
        </Card>
    )
}
