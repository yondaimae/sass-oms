"use client"

import {t} from "i18next"
import {AlertTriangle, ArrowDown, ArrowUp, Pencil, Trash2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent, CardHeader} from "@/components/ui/card"
import {Switch} from "@/components/ui/switch"
import {Badge} from "@/components/ui/badge"
import {MessageKeyMap} from "@/messages"
import {IResponsePreset} from "@/server/catalog/applications/dto/preset.dto"
import {presetUpdateAction} from "@/server/catalog/infrastructure/actions/presetUpdate.action"
import {presetMoveAction} from "@/server/catalog/infrastructure/actions/presetMove.action"
import {presetProblemText} from "@/components/catalog/preset-problems"

const text = MessageKeyMap.content

interface PresetCardProps {
    preset: IResponsePreset
    isFirst: boolean
    isLast: boolean
    busy: boolean
    canChange: boolean
    canDelete: boolean
    run: (call: () => Promise<unknown>) => Promise<void>
    onEdit: () => void
    onDelete: () => void
}

// B3 — การ์ดสูตร: ชื่อ · แพ็ก · ยอดลูก · รายการ · ⭐ ป้าย "ต้องแก้" + เหตุผล (คำนวณตอนอ่าน) · เปิด/ปิด · ขึ้น/ลง · แก้ · ลบ
export function PresetCard({preset, isFirst, isLast, busy, canChange, canDelete, run, onEdit, onDelete}: PresetCardProps) {
    return (
        <Card className={preset.isActive ? undefined : "opacity-70"}>
            <CardHeader className="gap-2 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h2 className="truncate text-lg font-semibold text-foreground">{preset.name}</h2>
                        {!preset.isUsable && (
                            <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3"/>{t(text.presetPageNeedsFix)}</Badge>
                        )}
                        {!preset.isActive && <Badge variant="secondary">{t(text.productPageInactive)}</Badge>}
                    </div>
                    <div className="flex items-center gap-1">
                        {canChange && (
                            <>
                                <Button size="icon" variant="ghost" aria-label={t(text.productPageMoveUp)} disabled={busy || isFirst}
                                        onClick={() => run(() => presetMoveAction({id: preset.id, direction: "UP"}))}>
                                    <ArrowUp className="h-4 w-4"/>
                                </Button>
                                <Button size="icon" variant="ghost" aria-label={t(text.productPageMoveDown)} disabled={busy || isLast}
                                        onClick={() => run(() => presetMoveAction({id: preset.id, direction: "DOWN"}))}>
                                    <ArrowDown className="h-4 w-4"/>
                                </Button>
                                <Button size="icon" variant="ghost" aria-label={t(text.packTypePageEdit)} disabled={busy} onClick={onEdit}>
                                    <Pencil className="h-4 w-4"/>
                                </Button>
                            </>
                        )}
                        {canDelete && (
                            <Button size="icon" variant="ghost" aria-label={t(text.productPageDelete)} disabled={busy} onClick={onDelete}>
                                <Trash2 className="h-4 w-4 text-destructive"/>
                            </Button>
                        )}
                    </div>
                </div>
                <p className="text-sm text-muted-foreground">
                    {preset.packTypeName} · {preset.totalBalls} / {preset.packSize ?? "–"} {t(text.presetPageBallUnit)}
                </p>
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Switch checked={preset.isActive} disabled={busy || !canChange}
                            onCheckedChange={(isActive) => run(() => presetUpdateAction({id: preset.id, isActive}))}/>
                    <span>{preset.isActive ? t(text.packTypePageActive) : t(text.productPageInactive)}</span>
                </label>
            </CardHeader>
            <CardContent className="space-y-3">
                {!preset.isUsable && (
                    <ul className="space-y-1 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                        {preset.problems.map((problem, index) => <li key={index}>{presetProblemText(problem, preset)}</li>)}
                    </ul>
                )}
                <ul className="divide-y rounded-md border text-sm">
                    {preset.items.map((item) => (
                        <li key={`${item.productId}:${item.productAttributeId ?? ""}`} className="flex items-center justify-between gap-2 px-3 py-2">
                            <span className="min-w-0 truncate text-foreground">
                                {item.productName}{item.attributeName ? ` · ${item.attributeName}` : ""}
                            </span>
                            <span className="shrink-0 text-muted-foreground">{item.ballCount} {t(text.presetPageBallUnit)}</span>
                        </li>
                    ))}
                </ul>
            </CardContent>
        </Card>
    )
}
