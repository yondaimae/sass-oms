import {validateKey} from './key/validate';
import {contentKey} from "./key/content";
import {errorKey} from "./key/error";
import {successKey} from "./key/success";


export const MessageKeyMap = {
    validate: validateKey,
    content: contentKey,
    error: errorKey,
    success: successKey
} as const;
