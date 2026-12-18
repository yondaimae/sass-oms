// Type Guard function
import {ResponseError} from "../dto/share.dto";

export function isResponseError(response: any): response is ResponseError {
    if (!response) return false;
    return !(response as ResponseError).success && (response as ResponseError).success !== undefined;
}
