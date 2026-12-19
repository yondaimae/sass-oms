export interface TourState {
    active: boolean
    stepIndex: number
}

export type TourAction =
    | { type: "START" }
    | { type: "NEXT" }
    | { type: "PREV" }
    | { type: "SKIP" }
    | { type: "FINISH" }

export function tourReducer(state: TourState, action: TourAction, totalSteps: number): TourState {
    switch (action.type) {
        case "START":
            // ไม่มี step (tour ปิดไว้ — S2a) = ไม่เริ่ม กันค้างสถานะ active ที่ไม่มีอะไรแสดง
            return totalSteps > 0 ? {active: true, stepIndex: 0} : state
        case "NEXT": {
            const nextIndex = state.stepIndex + 1
            if (nextIndex >= totalSteps) {
                return {...state, active: false}
            }
            return {...state, stepIndex: nextIndex}
        }
        case "PREV":
            return {...state, stepIndex: Math.max(0, state.stepIndex - 1)}
        case "SKIP":
        case "FINISH":
            return {...state, active: false}
        default:
            return state
    }
}
