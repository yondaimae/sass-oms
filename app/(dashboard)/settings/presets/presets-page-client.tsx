"use client"

import {useState} from "react"
import {useRouter} from "next/navigation"
import {t} from "i18next"
import {ListChecks, Plus} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import DeleteDialog from "@/components/common/dialog/deleteDialog"
import {MessageKeyMap} from "@/messages"
import {useRequirePermission} from "@/hooks/useRequirePermission"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"
import {IResponsePreset, IResponsePresetPage} from "@/server/catalog/applications/dto/preset.dto"
import {presetDeleteAction} from "@/server/catalog/infrastructure/actions/presetDelete.action"
import {PresetCard} from "@/components/catalog/preset-card"
import {PresetEditorDialog} from "@/components/catalog/preset-editor-dialog"
import {useCatalogRun} from "@/components/catalog/use-catalog-run"

const text = MessageKeyMap.content

// B3 — รายการสูตร + ตัวแก้สูตร · ใช้บนมือถือได้ · หลังแก้ไข router.refresh() (สถานะ "ต้องแก้" คำนวณใหม่ทุกครั้งที่อ่าน)
export function PresetsPageClient({initialData, loadFailed = false}: { initialData: IResponsePresetPage; loadFailed?: boolean }) {
    useRequirePermission('view_preset')
    const router = useRouter()
    const {hasPermission} = useDashboardProfile()
    const canAdd = hasPermission('add_preset')
    const canChange = hasPermission('change_preset')
    const canDelete = hasPermission('delete_preset')
    const refresh = () => router.refresh()
    const {busy, run} = useCatalogRun(refresh)
    const {presets, packTypes, products} = initialData

    const [editing, setEditing] = useState<{ preset: IResponsePreset | null } | null>(null)
    const [removal, setRemoval] = useState<IResponsePreset | null>(null)
    const [shownRemoval, setShownRemoval] = useState<IResponsePreset | null>(null)
    const noPackType = packTypes.length === 0

    return (
        <>
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-foreground md:text-3xl">{t(text.presetPageTitle)}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t(text.presetPageDescription)}</p>
                </div>
                {canAdd && (
                    <Button onClick={() => setEditing({preset: null})} className="w-full sm:w-auto" disabled={noPackType || loadFailed}>
                        <Plus className="mr-1 h-4 w-4"/>{t(text.presetPageAdd)}
                    </Button>
                )}
            </div>
            {canAdd && noPackType && !loadFailed && <p className="mb-4 text-sm text-muted-foreground">{t(text.presetPageNoPackType)}</p>}

            {loadFailed ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                        <p className="text-sm text-destructive">{t(text.presetPageLoadError)}</p>
                        <Button variant="outline" onClick={refresh}>{t(text.productPageRetry)}</Button>
                    </CardContent>
                </Card>
            ) : presets.length === 0 ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                        <ListChecks className="h-10 w-10 text-muted-foreground"/>
                        <p className="font-medium text-foreground">{t(text.presetPageEmptyTitle)}</p>
                        <p className="text-sm text-muted-foreground">{t(text.presetPageEmptyMessage)}</p>
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-4">
                    {presets.map((preset, index) => (
                        <PresetCard
                            key={preset.id}
                            preset={preset}
                            isFirst={index === 0}
                            isLast={index === presets.length - 1}
                            busy={busy}
                            canChange={canChange}
                            canDelete={canDelete}
                            run={run}
                            onEdit={() => setEditing({preset})}
                            onDelete={() => {
                                setShownRemoval(preset)
                                setRemoval(preset)
                            }}
                        />
                    ))}
                </div>
            )}

            <PresetEditorDialog
                open={editing !== null}
                onOpenChange={(open) => !open && setEditing(null)}
                preset={editing?.preset ?? null}
                packTypes={packTypes}
                products={products}
                onSuccess={refresh}
            />

            <DeleteDialog
                open={removal !== null}
                onOpenChange={(open) => !open && setRemoval(null)}
                item={{id: shownRemoval?.id ?? "", name: shownRemoval?.name ?? ""}}
                isDeleting={busy}
                title={t(text.presetPageDeleteTitle)}
                description={t(text.presetPageDeleteMessage)}
                onConfirm={() => {
                    const target = removal
                    if (!target) return
                    void run(() => presetDeleteAction(target.id), t(MessageKeyMap.success.delete)).then(() => setRemoval(null))
                }}
            />
        </>
    )
}
