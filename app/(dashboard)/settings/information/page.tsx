'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission";

import {useRouter} from "next/navigation";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {WorkSpaceProfileUpdateCommand} from "@/server/tenant/applications/dto/workSpace.dto";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";
import WorkSpaceProfileForm from "@/components/workspace/profileForm";

export default function WorkSpaceInformationPage() {
    useRequirePermission('view_setting');
    const router = useRouter();
    const {workSpace} = useDashboardProfile();

    const data: WorkSpaceProfileUpdateCommand | undefined = workSpace ? {
        name: workSpace.name,
        description: workSpace.description ?? "",
        logoPath: workSpace.logoPath,
        address: workSpace.address ?? "",
        mobile: workSpace.mobile ?? "",
        phone: workSpace.phone ?? "",
    } : undefined;

    return (
        <>
                    <div className="mb-6">
                        <h1 className="text-2xl font-bold text-foreground md:text-3xl">ข้อมูลหอพัก</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            จัดการชื่อ โลโก้ ที่อยู่ และช่องทางติดต่อของหอพัก
                        </p>
                    </div>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg font-semibold">ข้อมูลทั่วไป</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <WorkSpaceProfileForm defaultValues={data} currentLogoUrl={workSpace?.logoUrl} onSuccess={() => router.refresh()}/>
                        </CardContent>
                    </Card>
        </>
    )
}
