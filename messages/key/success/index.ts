import {CommonSuccessKey, commonSuccessKey} from "./common";
import {userSuccessKey, UserSuccessKey} from "./user";
import {authSuccessKey, AuthSuccessKey} from "./auth";

export const successKey = {
    ...commonSuccessKey,
    ...userSuccessKey,
    ...authSuccessKey,
} as const

export type SuccessKey =
    | CommonSuccessKey
    | UserSuccessKey
    | AuthSuccessKey

