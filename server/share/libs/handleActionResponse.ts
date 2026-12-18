import {MessageKeyMap} from "@/messages";
import {toast} from "sonner";
import {ValidationErrorHandler} from "@/server/share/libs/validation-error";
import {ErrorToast, UnExpectedErrorToast, ValidationErrorToast} from "@/components/ui/validationErrorToast";
import React from "react";

interface BasicResponse {
    success: boolean;
    code?: string;
    statusCode?: number;
    message?: string;
    issues?: any[];
    traceId?: string;
}

export const handleActionResponse = (
    response: BasicResponse | null | undefined | void,
    onSuccess?: () => void,
    successMsg: string = MessageKeyMap.success.save,
    onError?: () => void,
    showToast: boolean = true,
) => {
    if (!response || (response && (response.success || response.success === undefined))) {
        if (showToast) {
            toast.success(successMsg);
        }
        if (onSuccess) onSuccess();
        return;
    }

    // 2. กรณี Error: Validation (Zod)
    if (response.code === 'VALIDATION_ERROR' && response.issues?.length) {
        const formattedErrors = ValidationErrorHandler.formatZodIssues(response.issues);
        toast.error(React.createElement(ValidationErrorToast, {errors: formattedErrors}));
        if (onError) onError();
        return;
    }

    // 3. กรณี Error: General Message
    if (response.statusCode !== 500 && response.message) {
        toast.error(React.createElement(ErrorToast, {errorMessage: response.message}));
        if (onError) onError();
        return;
    }

    const toastId = toast(
        React.createElement(UnExpectedErrorToast, {
            traceId: response.traceId ?? "",
            errorMessage: 'error.common.common',
            onCloseAction: () => toast.dismiss(toastId) // ส่งฟังก์ชันปิดไปให้ Component
        }), {
            duration: 5000,
            closeButton: true,
        }
    );
    if (onError) onError();
    return;
};
