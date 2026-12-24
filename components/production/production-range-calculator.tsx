"use client"

import {useState} from "react"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {t} from "i18next"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {MessageKeyMap} from "@/messages"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {ProductionRangeFormInput, ProductionRangeFormSchema} from "@/server/order/applications/dto/order.dto"
import {IResponseProductionRange} from "@/server/order/applications/production-range-read/productionRangeRead.orchestrator"
import {productionRangeAction} from "@/server/order/infrastructure/actions/productionRange.action"
import {addDaysToIso} from "@/server/order/domain/services/orderDate.service"
import {Balls, Breakdown} from "@/components/production/production-breakdown"
import {periodLabel} from "@/components/production/production-date"

const text = MessageKeyMap.content
const DEFAULT_RANGE_DAYS = 6

// B8 — "คำนวณยอดที่ต้องทำ" ตามช่วงวันส่ง — docs/feature/bakery/B8-production-range.md
// คำนวณเมื่อกดปุ่ม/Enter เท่านั้น (ไม่คำนวณตอนเปิดหน้า/เปลี่ยนวัน) · ไม่ใช้ useFormAction เพราะต้องใช้ผลของ action (read) ไม่ใช่ toast
// ป้ายช่วงในผลมาจากคำตอบ (from/to) — แก้ช่องหลังคำนวณแล้วป้ายไม่เพี้ยน · state อยู่ใน component นี้ → เลื่อนสัปดาห์ ‹ › แล้วผลยังอยู่
// ตัวเลขเป็นข้อความธรรมดา ไม่ใช้ Intl/toLocale (กัน hydration mismatch)
export function ProductionRangeCalculator({today}: { today: string }) {
    const form = useForm<ProductionRangeFormInput>({
        mode: "onBlur",
        resolver: zodResolver(ProductionRangeFormSchema),
        defaultValues: {from: today, to: addDaysToIso(today, DEFAULT_RANGE_DAYS)},
    })
    const {register, handleSubmit, formState: {errors}} = form
    const [result, setResult] = useState<IResponseProductionRange | null>(null)
    const [failed, setFailed] = useState(false)
    const [isLoading, setIsLoading] = useState(false)

    const calculate = async (values: ProductionRangeFormInput) => {
        setIsLoading(true)
        setFailed(false)
        try {
            const response = await productionRangeAction({from: values.from, to: values.to})
            if (isResponseError(response)) {
                setResult(null)
                setFailed(true)
            } else {
                setResult(response)
            }
        } catch {
            setResult(null)
            setFailed(true)
        } finally {
            setIsLoading(false)
        }
    }
    // ช่วงผิด → ไม่เรียก action และซ่อนผลเดิม (ผลเดิมไม่ตรงกับช่องที่กรอกแล้ว)
    const onInvalid = () => {
        setResult(null)
        setFailed(false)
    }

    const field = (name: "from" | "to", label: string) => {
        const id = `production-range-${name}`
        const message = errors[name]?.message
        return (
            <div className="min-w-0 space-y-1.5">
                <Label htmlFor={id}>{label}</Label>
                <Input id={id} type="date" aria-invalid={message ? true : undefined}
                       aria-describedby={message ? `${id}-error` : undefined} {...register(name)}/>
                {message && <p id={`${id}-error`} className="text-sm text-destructive">{t(message)}</p>}
            </div>
        )
    }

    return (
        <section data-testid="production-range" aria-labelledby="production-range-title"
                 className="mb-6 max-w-[560px] overflow-hidden rounded-xl border border-production-line bg-card p-4 text-card-foreground">
            <h2 id="production-range-title" className="mb-3 text-lg font-semibold">{t(text.productionRangeTitle)}</h2>
            <form noValidate onSubmit={handleSubmit(calculate, onInvalid)} className="space-y-3">
                {/* auto-fit: 2 ช่องเมื่อพอ (≥150px ต่อช่อง) · จอแคบ (360px) ซ้อนกันเอง ไม่ล้น */}
                <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
                    {field("from", t(text.productionRangeFrom))}
                    {field("to", t(text.productionRangeTo))}
                </div>
                <Button type="submit" className="w-full" disabled={isLoading}>
                    {isLoading ? t(text.productionRangeLoading) : t(text.productionRangeSubmit)}
                </Button>
            </form>

            <div data-testid="production-range-result" aria-live="polite">
                {failed && <p role="alert" className="mt-4 text-sm text-destructive">{t(text.productionRangeError)}</p>}
                {result && <RangeResult result={result}/>}
            </div>
        </section>
    )
}

function RangeResult({result}: { result: IResponseProductionRange }) {
    const period = periodLabel(result.from, result.to)
    const blockClass = "mt-4 space-y-3 rounded-lg border-l-[6px] border-production-day-bar bg-production-day-open p-3"
    if (result.orderCount === 0) {
        return (
            <div className={blockClass}>
                <p className="text-sm text-production-sub">{period}</p>
                <p className="font-medium">{t(text.productionRangeEmpty)}</p>
            </div>
        )
    }
    return (
        <div className={blockClass}>
            <div>
                <p className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{t(text.productionRangeTotalLabel)}</span>
                    <span className="whitespace-nowrap">
                        <span data-testid="production-range-total" className="text-3xl font-semibold text-production-number">{result.totalBalls}</span>{" "}
                        <span className="text-sm text-production-sub">{t(text.productionBallUnit)}</span>
                    </span>
                </p>
                <p data-testid="production-range-sub" className="text-sm text-production-sub">
                    {period} · {t(text.productionRangeCounts, {doughs: result.groups.length, fillings: result.fillings.length, orders: result.orderCount})}
                </p>
            </div>
            <Breakdown groups={result.groups}/>
            {result.fillings.length > 0 && (
                <div data-testid="production-range-fillings" className="rounded-lg bg-card p-3 text-card-foreground">
                    <p className="pb-1 font-medium text-production-number">{t(text.productionRangeFillings)}</p>
                    <ul className="divide-y divide-production-line">
                        {result.fillings.map((filling) => (
                            <li key={filling.name} className="flex items-baseline justify-between gap-2 py-1.5 text-[15px]">
                                <span className="min-w-0 truncate">{filling.name}</span>
                                <Balls balls={filling.ballCount}/>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    )
}
