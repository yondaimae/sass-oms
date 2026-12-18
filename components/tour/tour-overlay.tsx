"use client"

import type {CSSProperties} from "react"
import {useEffect, useState} from "react"
import {createPortal} from "react-dom"
import {ChevronLeft, ChevronRight, X} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card} from "@/components/ui/card"
import type {TourStep} from "@/components/tour/tour-steps"

interface TourOverlayProps {
    step: TourStep
    stepIndex: number
    totalSteps: number
    onNext: () => void
    onPrev: () => void
    onSkip: () => void
}

const FIND_TIMEOUT_MS = 2000
const SPOTLIGHT_PADDING = 8
const TOOLTIP_WIDTH = 320

function computeTooltipStyle(rect: DOMRect, placement: TourStep["placement"]): CSSProperties {
    const gap = SPOTLIGHT_PADDING + 12
    let top = rect.top
    let left = rect.left

    switch (placement) {
        case "bottom":
            top = rect.bottom + gap
            left = rect.left
            break
        case "top":
            top = rect.top - gap
            left = rect.left
            break
        case "left":
            top = rect.top
            left = rect.left - TOOLTIP_WIDTH - gap
            break
        case "right":
            top = rect.top
            left = rect.right + gap
            break
    }

    left = Math.min(Math.max(16, left), Math.max(16, window.innerWidth - TOOLTIP_WIDTH - 16))
    top = Math.min(Math.max(16, top), window.innerHeight - 16)

    return {position: "fixed", top, left, width: TOOLTIP_WIDTH}
}

export function TourOverlay({step, stepIndex, totalSteps, onNext, onPrev, onSkip}: TourOverlayProps) {
    const [rect, setRect] = useState<DOMRect | null>(null)

    useEffect(() => {
        setRect(null)
        let cancelled = false
        const startedAt = Date.now()

        const poll = () => {
            if (cancelled) return
            const el = document.querySelector(`[data-tour="${step.selector}"]`)
            if (el) {
                el.scrollIntoView({behavior: "auto", block: "center", inline: "nearest"})
                requestAnimationFrame(() => {
                    if (!cancelled) setRect(el.getBoundingClientRect())
                })
                return
            }
            if (Date.now() - startedAt > FIND_TIMEOUT_MS) {
                // target ไม่ mount ในเวลาที่กำหนด (เช่น sidebar ถูกซ่อนที่ mobile breakpoint) — ข้าม step นี้ไปเงียบๆ
                onNext()
                return
            }
            requestAnimationFrame(poll)
        }
        poll()

        return () => {
            cancelled = true
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step.selector])

    useEffect(() => {
        if (!rect) return
        const el = document.querySelector(`[data-tour="${step.selector}"]`)
        if (!el) return
        const reposition = () => setRect(el.getBoundingClientRect())
        window.addEventListener("resize", reposition)
        window.addEventListener("scroll", reposition, true)
        return () => {
            window.removeEventListener("resize", reposition)
            window.removeEventListener("scroll", reposition, true)
        }
    }, [rect, step.selector])

    if (typeof document === "undefined" || !rect) return null

    const spotlightStyle: CSSProperties = {
        position: "fixed",
        top: rect.top - SPOTLIGHT_PADDING,
        left: rect.left - SPOTLIGHT_PADDING,
        width: rect.width + SPOTLIGHT_PADDING * 2,
        height: rect.height + SPOTLIGHT_PADDING * 2,
        borderRadius: 12,
        boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.6)",
        pointerEvents: "none",
        zIndex: 100,
    }

    return createPortal(
        <>
            <div className="fixed inset-0 z-[99]" aria-hidden/>
            <div style={spotlightStyle}/>
            <Card style={computeTooltipStyle(rect, step.placement)} className="fixed z-[101] max-w-[90vw] p-4 shadow-xl">
                <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-foreground">{step.title}</h3>
                    <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0" onClick={onSkip}>
                        <X className="h-4 w-4"/>
                        <span className="sr-only">ข้ามทัวร์นี้</span>
                    </Button>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{step.description}</p>
                <div className="mt-4 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">{stepIndex + 1} / {totalSteps}</span>
                    <div className="flex gap-2">
                        {stepIndex > 0 && (
                            <Button variant="outline" size="sm" onClick={onPrev}>
                                <ChevronLeft className="mr-1 h-4 w-4"/>
                                ย้อนกลับ
                            </Button>
                        )}
                        <Button size="sm" onClick={onNext}>
                            {stepIndex === totalSteps - 1 ? "เสร็จสิ้น" : "ถัดไป"}
                            {stepIndex < totalSteps - 1 && <ChevronRight className="ml-1 h-4 w-4"/>}
                        </Button>
                    </div>
                </div>
            </Card>
        </>,
        document.body,
    )
}
