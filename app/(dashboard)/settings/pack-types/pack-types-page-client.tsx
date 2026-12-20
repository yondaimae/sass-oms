"use client"

import {useState} from "react"
import {useRouter} from "next/navigation"
import {t} from "i18next"
import {ArrowDown, ArrowUp, Package, Pencil, Plus, Trash2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {Switch} from "@/components/ui/switch"
import {Badge} from "@/components/ui/badge"
import DeleteDialog from "@/components/common/dialog/deleteDialog"
import {MessageKeyMap} from "@/messages"
import {useRequirePermission} from "@/hooks/useRequirePermission"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"
import {IResponsePackType} from "@/server/catalog/applications/dto/packType.dto"
import {packTypeUpdateAction} from "@/server/catalog/infrastructure/actions/packTypeUpdate.action"
import {packTypeMoveAction} from "@/server/catalog/infrastructure/actions/packTypeMove.action"
import {packTypeDeleteAction} from "@/server/catalog/infrastructure/actions/packTypeDelete.action"
import {PackTypeDialog} from "@/components/catalog/pack-type-dialog"
import {useCatalogRun} from "@/components/catalog/use-catalog-run"

const text = MessageKeyMap.content

// B3 — รายการแพ็ก: ชื่อ · กี่ลูก · เปิด/ปิด · ขึ้น/ลง · แก้ · ลบ (ยืนยันก่อน) · ใช้บนมือถือได้ · หลังแก้ไข router.refresh()
// ปุ่มซ่อนตามสิทธิ์ (UX เท่านั้น — server action ตรวจ requiredPermission จริง)
export function PackTypesPageClient({initialData, loadFailed = false}: { initialData: IResponsePackType[]; loadFailed?: boolean }) {
    useRequirePermission('view_pack_type')
    const router = useRouter()
    const {hasPermission} = useDashboardProfile()
    const canAdd = hasPermission('add_pack_type')
    const canChange = hasPermission('change_pack_type')
    const canDelete = hasPermission('delete_pack_type')
    const refresh = () => router.refresh()
    const {busy, run} = useCatalogRun(refresh)

    const [editing, setEditing] = useState<{ packType: IResponsePackType | null } | null>(null)
    const [removal, setRemoval] = useState<IResponsePackType | null>(null)
    // ข้อความใน dialog ลบไม่หายระหว่าง animation ปิด (แบบเดียวกับ B2 review L6)
    const [shownRemoval, setShownRemoval] = useState<IResponsePackType | null>(null)

    return (
        <>
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-foreground md:text-3xl">{t(text.packTypePageTitle)}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t(text.packTypePageDescription)}</p>
                </div>
                {canAdd && (
                    <Button onClick={() => setEditing({packType: null})} className="w-full sm:w-auto">
                        <Plus className="mr-1 h-4 w-4"/>{t(text.packTypePageAdd)}
                    </Button>
                )}
            </div>

            {loadFailed ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                        <p className="text-sm text-destructive">{t(text.packTypePageLoadError)}</p>
                        <Button variant="outline" onClick={refresh}>{t(text.productPageRetry)}</Button>
                    </CardContent>
                </Card>
            ) : initialData.length === 0 ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                        <Package className="h-10 w-10 text-muted-foreground"/>
                        <p className="font-medium text-foreground">{t(text.packTypePageEmptyTitle)}</p>
                        <p className="text-sm text-muted-foreground">{t(text.packTypePageEmptyMessage)}</p>
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="p-0">
                        <ul className="divide-y">
                            {initialData.map((packType, index) => (
                                <li key={packType.id} className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${packType.isActive ? "" : "opacity-70"}`}>
                                    <div className="flex min-w-0 items-center gap-3">
                                        <Switch checked={packType.isActive} disabled={busy || !canChange}
                                                aria-label={packType.isActive ? t(text.packTypePageActive) : t(text.packTypePageInactive)}
                                                onCheckedChange={(isActive) => run(() => packTypeUpdateAction({id: packType.id, isActive}))}/>
                                        <div className="min-w-0">
                                            <p className="truncate font-medium text-foreground">{packType.name}</p>
                                            <p className="text-sm text-muted-foreground">{packType.ballCount} {t(text.packTypePageBallUnit)}</p>
                                        </div>
                                        {!packType.isActive && <Badge variant="secondary">{t(text.packTypePageInactive)}</Badge>}
                                    </div>
                                    <div className="flex items-center gap-1">
                                        {canChange && (
                                            <>
                                                <Button size="icon" variant="ghost" aria-label={t(text.productPageMoveUp)} disabled={busy || index === 0}
                                                        onClick={() => run(() => packTypeMoveAction({id: packType.id, direction: "UP"}))}>
                                                    <ArrowUp className="h-4 w-4"/>
                                                </Button>
                                                <Button size="icon" variant="ghost" aria-label={t(text.productPageMoveDown)}
                                                        disabled={busy || index === initialData.length - 1}
                                                        onClick={() => run(() => packTypeMoveAction({id: packType.id, direction: "DOWN"}))}>
                                                    <ArrowDown className="h-4 w-4"/>
                                                </Button>
                                                <Button size="icon" variant="ghost" aria-label={t(text.packTypePageEdit)} disabled={busy}
                                                        onClick={() => setEditing({packType})}>
                                                    <Pencil className="h-4 w-4"/>
                                                </Button>
                                            </>
                                        )}
                                        {canDelete && (
                                            <Button size="icon" variant="ghost" aria-label={t(text.productPageDelete)} disabled={busy}
                                                    onClick={() => {
                                                        setShownRemoval(packType)
                                                        setRemoval(packType)
                                                    }}>
                                                <Trash2 className="h-4 w-4 text-destructive"/>
                                            </Button>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </CardContent>
                </Card>
            )}

            <PackTypeDialog
                open={editing !== null}
                onOpenChange={(open) => !open && setEditing(null)}
                packType={editing?.packType ?? null}
                onSuccess={refresh}
            />

            <DeleteDialog
                open={removal !== null}
                onOpenChange={(open) => !open && setRemoval(null)}
                item={{id: shownRemoval?.id ?? "", name: shownRemoval?.name ?? ""}}
                isDeleting={busy}
                title={t(text.packTypePageDeleteTitle)}
                description={t(text.packTypePageDeleteMessage)}
                onConfirm={() => {
                    const target = removal
                    if (!target) return
                    void run(() => packTypeDeleteAction(target.id), t(MessageKeyMap.success.delete)).then(() => setRemoval(null))
                }}
            />
        </>
    )
}
