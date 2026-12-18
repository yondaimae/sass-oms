export const roomKeyError = {
    nameExist: 'error.common.nameExist',
    limitExceeded: 'error.room.limitExceeded',
    planExpired: 'error.room.planExpired',
} as const
export type RoomErrorKey =
    (typeof roomKeyError)[keyof typeof roomKeyError];
