import {MessageKeyMap} from './messageKeyMapping';

/** union ของ message key ทั้งระบบ */
export type MessageKey =
    {
        [K in keyof typeof MessageKeyMap]:
        (typeof MessageKeyMap[K])[keyof typeof MessageKeyMap[K]];
    }[keyof typeof MessageKeyMap];
