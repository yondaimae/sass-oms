"use client"

import {createContext, useContext, useEffect, useReducer, useRef} from "react"
import {usePathname, useRouter} from "next/navigation"
import {tourReducer, TourAction, TourState} from "@/components/tour/tour-reducer"
import {shouldAutoStartTour} from "@/components/tour/shouldAutoStartTour"
import {tourSteps, TourStep} from "@/components/tour/tour-steps"
import {TourOverlay} from "@/components/tour/tour-overlay"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {workSpaceProfileReadAction} from "@/server/tenant/infrastructure/actions/workSpaceProfileRead.action"
import {workSpaceTourCompleteAction} from "@/server/tenant/infrastructure/actions/workSpaceTourComplete.action"

const STORAGE_KEY = "dorm.tour.progress"

interface TourContextValue {
    active: boolean
    currentStep: TourStep | null
    stepIndex: number
    totalSteps: number
    startTour: () => void
    nextStep: () => void
    prevStep: () => void
    skipTour: () => void
}

const TourContext = createContext<TourContextValue | null>(null)

export function useTour(): TourContextValue {
    const ctx = useContext(TourContext)
    if (!ctx) throw new Error("useTour must be used within a TourProvider")
    return ctx
}

function readInitialState(): TourState {
    if (typeof window === "undefined") return {active: false, stepIndex: 0}
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return {active: false, stepIndex: 0}
    const stepIndex = Number(raw)
    if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= tourSteps.length) {
        return {active: false, stepIndex: 0}
    }
    return {active: true, stepIndex}
}

export function TourProvider({children}: { children: React.ReactNode }) {
    const router = useRouter()
    const pathname = usePathname()
    const [state, dispatch] = useReducer(
        (s: TourState, action: TourAction) => tourReducer(s, action, tourSteps.length),
        null,
        readInitialState,
    )
    const wasActiveRef = useRef(state.active)

    const currentStep: TourStep | null = state.active ? tourSteps[state.stepIndex] ?? null : null

    // เก็บ step ปัจจุบันไว้กัน progress หายถ้า user refresh หน้ากลางทัวร์
    useEffect(() => {
        if (state.active) {
            window.localStorage.setItem(STORAGE_KEY, String(state.stepIndex))
        } else {
            window.localStorage.removeItem(STORAGE_KEY)
        }
    }, [state.active, state.stepIndex])

    // จบทัวร์ (ครบ step สุดท้าย หรือกดข้าม) → mark tourCompletedAt ฝั่ง server ครั้งเดียวต่อรอบ
    useEffect(() => {
        if (wasActiveRef.current && !state.active) {
            void workSpaceTourCompleteAction()
        }
        wasActiveRef.current = state.active
    }, [state.active])

    // พาไปหน้าที่ step ปัจจุบันต้องอยู่ ถ้ายังไม่ได้อยู่หน้านั้น
    useEffect(() => {
        if (currentStep && currentStep.page !== pathname) {
            router.push(currentStep.page)
        }
    }, [currentStep, pathname, router])

    // auto-start ครั้งเดียวต่อ workspace หลังจบ first-time setup wizard
    useEffect(() => {
        if (pathname !== "/") return

        async function checkAutoStart() {
            // workSpaceProfileReadAction คืน WorkSpaceProps ทั้งก้อน (รวม setupCompletedAt และ tourCompletedAt)
            // อยู่แล้ว จึงเรียกครั้งเดียวแทนที่จะยิง workSpaceSetupStatusReadAction + workSpaceTourStatusReadAction
            // แยกกัน (ทั้งคู่ query แถวเดียวกันซ้ำ)
            const profileRes = await workSpaceProfileReadAction()
            if (isResponseError(profileRes)) return
            if (shouldAutoStartTour({
                setupCompletedAt: profileRes.setupCompletedAt ?? null,
                tourCompletedAt: profileRes.tourCompletedAt ?? null,
                isTourActive: state.active,
            })) {
                dispatch({type: "START"})
            }
        }

        void checkAutoStart()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname])

    const value: TourContextValue = {
        active: state.active,
        currentStep,
        stepIndex: state.stepIndex,
        totalSteps: tourSteps.length,
        startTour: () => dispatch({type: "START"}),
        nextStep: () => dispatch({type: "NEXT"}),
        prevStep: () => dispatch({type: "PREV"}),
        skipTour: () => dispatch({type: "SKIP"}),
    }

    return (
        <TourContext.Provider value={value}>
            {children}
            {state.active && currentStep && currentStep.page === pathname && (
                <TourOverlay
                    step={currentStep}
                    stepIndex={state.stepIndex}
                    totalSteps={tourSteps.length}
                    onNext={value.nextStep}
                    onPrev={value.prevStep}
                    onSkip={value.skipTour}
                />
            )}
        </TourContext.Provider>
    )
}
