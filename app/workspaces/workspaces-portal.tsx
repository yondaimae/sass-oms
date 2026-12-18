"use client"

import {useState} from "react"
import {useRouter} from "next/navigation"
import Link from "next/link"
import {Building2, CheckCircle2, LogIn, Loader2, LogOut, Pencil, Plus, Trash2} from "lucide-react"
import {toast} from "sonner"
import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {Button} from "@/components/ui/button"
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card"
import {Badge} from "@/components/ui/badge"
import {TenantNotice} from "@/components/tenant/tenant-notice"
import type {TenantNotice as TenantNoticeData} from "@/server/tenant/domain/services/tenantStatusEvaluation.service"
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import DeleteDialog from "@/components/common/dialog/deleteDialog"
import WorkSpaceManageForm from "@/components/workspace/manageForm"
import {IResponseWorkSpaceListItem} from "@/server/tenant/applications/dto/workSpaceManage.dto"
import {workspaceDeleteAction} from "@/server/tenant/infrastructure/actions/workspaceDelete.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {signOutUser} from "@/hooks/signOutRequest"
import {useSignOut} from "@/hooks/useSignOut"
import {workspaceSwitchAction} from "@/server/auth/infrastructure/actions/workspaceSwitch.action"
import {announceActiveWorkspace} from "@/components/dashboard/activeWorkspaceChannel"
import {WorkspaceTabGuard} from "@/components/dashboard/workspace-tab-guard"

export interface WorkspacesPortalProps {
    initialWorkspaces: IResponseWorkSpaceListItem[]
    canCreate: boolean
    canCreateMore: boolean
    canChange: boolean
    canDelete: boolean
    tenantNotice: TenantNoticeData
    canPurchasePlan: boolean
}

export function WorkspacesPortal({initialWorkspaces, canCreate, canCreateMore, canChange, canDelete, tenantNotice, canPurchasePlan}: WorkspacesPortalProps) {
    const router = useRouter()
    const {isSigningOut, signOut: handleSignOut} = useSignOut(signOutUser)
    const [formTarget, setFormTarget] = useState<IResponseWorkSpaceListItem | null | "new">(null)
    const [showCreateConfirm, setShowCreateConfirm] = useState(false)
    const [deleteTarget, setDeleteTarget] = useState<IResponseWorkSpaceListItem | null>(null)
    const [isDeleting, setIsDeleting] = useState(false)
    const [switchingId, setSwitchingId] = useState<string | null>(null)
    const ownWorkspaces = initialWorkspaces.filter((workspace) => !workspace.otherTenant)
    const otherTenantWorkspaces = initialWorkspaces.filter((workspace) => workspace.otherTenant)
    // หน้านี้อยู่นอก dashboard layout จึงต้องมี guard ของตัวเอง — ระหว่างที่ tab นี้สลับเอง ใช้ id ปลายทาง ไม่งั้น message ที่ tab นี้ประกาศ
    // (BroadcastChannel ส่งถึง channel อื่นใน tab เดียวกันด้วย) จะบล็อกตัวเอง ดู docs/fix/workspace/multi-tab-workspace-guard.md
    const guardedWorkspaceId = switchingId ?? initialWorkspaces.find((workspace) => workspace.isActive)?.id


    const handleSwitch = async (workspaceId: string) => {
        setSwitchingId(workspaceId)
        try {
            const response = await workspaceSwitchAction({workspaceId})
            if (isResponseError(response)) {
                toast.error(t(response.message))
                setSwitchingId(null)
                return
            }
            // tab อื่นที่ยังเปิดหอพักเดิมอยู่ต้องรู้ทันที ไม่งั้นบันทึกจาก tab นั้นจะลงหอพักใหม่ (cookie ใช้ร่วมกันทุก tab) ดู
            // docs/fix/workspace/multi-tab-workspace-guard.md
            announceActiveWorkspace(workspaceId)
            // ห้ามใช้ window.location.assign ที่นี่ — server action ที่ set cookie ทำให้ Next ส่ง RSC payload ที่
            // refresh แล้วตามมาใน response stream เดียวกัน การ hard navigation ทันทีหลัง await จะ abort stream นั้น
            // กลางคัน ได้ "TypeError: Error in input stream" ส่วน Router Cache เก่าไม่ต้องห่วง: Next invalidate
            // ให้เองอัตโนมัติเมื่อ server action เรียก cookies().set/delete
            router.push("/")
        } catch {
            toast.error(t(MessageKeyMap.error.common))
            setSwitchingId(null)
        }
    }

    const handleFormSuccess = () => {
        setFormTarget(null)
        router.refresh()
    }

    const handleDeleteConfirm = async () => {
        if (!deleteTarget) return
        setIsDeleting(true)
        try {
            const response = await workspaceDeleteAction({id: deleteTarget.id})
            if (isResponseError(response)) {
                toast.error(t(response.message))
            } else {
                toast.success(t(MessageKeyMap.success.delete))
                router.refresh()
            }
        } catch {
            toast.error(t(MessageKeyMap.error.common))
        } finally {
            setIsDeleting(false)
            setDeleteTarget(null)
        }
    }

    // หอพักของเจ้าอื่น (otherTenant) สลับได้อย่างเดียว — แก้/ลบเป็นสิทธิ์ของ tenant นั้น ดู docs/fix/users/add-member-from-other-tenant.md
    const renderCard = (workspace: IResponseWorkSpaceListItem, manageable: boolean) => (
        <Card
            key={workspace.id}
            className={workspace.isActive ? "border-primary shadow-md ring-1 ring-primary" : ""}
        >
            <CardHeader>
                {workspace.isActive && (
                    <Badge className="w-fit gap-1">
                        <CheckCircle2 className="h-3 w-3"/>
                        กำลังใช้งาน
                    </Badge>
                )}
                <CardTitle className="text-lg">{workspace.name}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <p className="min-h-10 text-sm text-muted-foreground">
                    {workspace.description || "ไม่มีคำอธิบาย"}
                </p>
                <p className="text-xs text-muted-foreground/70">
                    สร้างเมื่อ {new Date(workspace.createdAt).toLocaleDateString("th-TH", {
                    year: "numeric", month: "long", day: "numeric",
                })}
                </p>
                {workspace.isActive ? (
                    <Button size="sm" disabled>
                        <CheckCircle2 className="mr-2 h-4 w-4"/>
                        เข้าใช้งานอยู่
                    </Button>
                ) : (
                    <Button
                        size="sm"
                        className="w-full"
                        disabled={switchingId !== null}
                        onClick={() => handleSwitch(workspace.id)}
                    >
                        {switchingId === workspace.id
                            ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                            : <LogIn className="mr-2 h-4 w-4"/>}
                        สลับไปที่นี่
                    </Button>
                )}
                <div className="flex gap-2">
                    {manageable && canChange && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="flex-1"
                            onClick={() => setFormTarget(workspace)}
                        >
                            <Pencil className="mr-2 h-4 w-4"/>
                            แก้ไข
                        </Button>
                    )}
                    {manageable && canDelete && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="flex-1 text-destructive hover:text-destructive"
                            disabled={workspace.isActive}
                            onClick={() => setDeleteTarget(workspace)}
                        >
                            <Trash2 className="mr-2 h-4 w-4"/>
                            ลบ
                        </Button>
                    )}
                </div>
            </CardContent>
        </Card>
    )

    return (
        <div className="min-h-screen bg-gradient-to-b from-primary/10 via-background to-background">
            {guardedWorkspaceId && <WorkspaceTabGuard workSpaceId={guardedWorkspaceId}/>}
            <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-8 sm:px-6 lg:px-8">
                <TenantNotice notice={tenantNotice} canPurchasePlan={canPurchasePlan} className="mb-6"/>
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Building2 className="h-4 w-4"/>
                        <span style={{color: "#cb0032"}}>CodeNormal</span>&nbsp;<span style={{color: "#00cba9"}}>Dorm</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="ghost" size="sm" asChild>
                            <Link href="/">กลับสู่แดชบอร์ด</Link>
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-muted-foreground"
                            disabled={isSigningOut}
                            onClick={handleSignOut}
                        >
                            <LogOut className="mr-2 h-4 w-4"/>
                            {t(MessageKeyMap.content.logOut)}
                        </Button>
                    </div>
                </div>

                <header className="mb-10 mt-10 text-center">
                    <h1 className="text-2xl font-bold text-foreground md:text-3xl">พื้นที่ทำงานของคุณ</h1>
                    <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
                        เลือกพื้นที่ทำงานที่กำลังใช้งาน หรือจัดการพื้นที่ทำงานทั้งหมดภายใต้บัญชีของคุณ
                    </p>
                </header>

                <div className={`grid grid-cols-1 gap-4 pb-10 sm:grid-cols-2 lg:grid-cols-3 ${otherTenantWorkspaces.length > 0 ? "" : "flex-1"}`}>
                    {ownWorkspaces.map((workspace) => renderCard(workspace, true))}

                    {canCreate && (
                        <button
                            type="button"
                            onClick={() => setShowCreateConfirm(true)}
                            className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-muted-foreground/30 text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                        >
                            <Plus className="h-8 w-8"/>
                            <span className="font-medium">สร้างพื้นที่ทำงานใหม่</span>
                        </button>
                    )}
                </div>

                {otherTenantWorkspaces.length > 0 && (
                    <section data-testid="other-tenant-workspaces" className="pb-10">
                        <h2 className="mb-1 text-lg font-semibold text-foreground">หอพักอื่นที่คุณเป็นสมาชิก</h2>
                        <p className="mb-4 text-sm text-muted-foreground">หอพักของเจ้าของรายอื่นที่เพิ่มคุณเป็นสมาชิก — สลับไปใช้งานได้ตามสิทธิ์ที่ได้รับ</p>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {otherTenantWorkspaces.map((workspace) => renderCard(workspace, false))}
                        </div>
                    </section>
                )}
            </div>

            <AlertDialog open={showCreateConfirm} onOpenChange={setShowCreateConfirm}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {canCreateMore ? "สร้างพื้นที่ทำงานใหม่?" : "ถึงขีดจำกัดของแผนที่ใช้งานอยู่แล้ว"}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {canCreateMore
                                ? "พื้นที่ทำงานใหม่จะถูกนับรวมในโควตาของแผนที่คุณใช้งานอยู่ทันที และคุณจะเป็นเจ้าของ (Owner) ของพื้นที่ทำงานนี้โดยอัตโนมัติ ยืนยันที่จะดำเนินการต่อหรือไม่?"
                                : "แผนปัจจุบันของคุณไม่รองรับพื้นที่ทำงานเพิ่มแล้ว กรุณาอัปเกรดแผนเพื่อสร้างพื้นที่ทำงานใหม่"}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
                        {canCreateMore ? (
                            <AlertDialogAction
                                onClick={() => {
                                    setShowCreateConfirm(false)
                                    setFormTarget("new")
                                }}
                            >
                                ดำเนินการต่อ
                            </AlertDialogAction>
                        ) : (
                            <AlertDialogAction
                                onClick={() => {
                                    setShowCreateConfirm(false)
                                    router.push("/settings/plan")
                                }}
                            >
                                ดูแผนการใช้งาน
                            </AlertDialogAction>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={formTarget !== null} onOpenChange={(open) => !open && setFormTarget(null)}>
                <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl sm:w-full">
                    <DialogHeader>
                        <DialogTitle>{formTarget === "new" ? "สร้างพื้นที่ทำงานใหม่" : "แก้ไขพื้นที่ทำงาน"}</DialogTitle>
                        <DialogDescription>
                            {formTarget === "new" ? "กรอกชื่อพื้นที่ทำงานใหม่ของคุณ" : "แก้ไขชื่อหรือคำอธิบายของพื้นที่ทำงานนี้"}
                        </DialogDescription>
                    </DialogHeader>
                    {formTarget !== null && (
                        <WorkSpaceManageForm
                            mode={formTarget === "new" ? "add" : "edit"}
                            onSuccess={handleFormSuccess}
                            defaultValues={formTarget === "new" ? undefined : {
                                id: formTarget.id, name: formTarget.name, description: formTarget.description,
                            }}
                        />
                    )}
                </DialogContent>
            </Dialog>

            {deleteTarget && (
                <DeleteDialog
                    open={deleteTarget !== null}
                    onOpenChange={(open) => !open && setDeleteTarget(null)}
                    item={{id: deleteTarget.id, name: deleteTarget.name}}
                    onConfirm={handleDeleteConfirm}
                    isDeleting={isDeleting}
                />
            )}
        </div>
    )
}
