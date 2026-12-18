'use client'


import {useState} from "react";
import {toast} from "sonner";
import {MessageKeyMap} from "@/messages";
import {t} from "i18next";
import {handleActionResponse} from "@/server/share/libs/handleActionResponse";

interface ActionResponse {
    success: boolean;
    code?: string;
    message?: string;
    issues?: any[];

    [key: string]: any;
}

export const useFormAction = <T, >(
    action: (data: T) => Promise<ActionResponse | undefined | null | any | void>,
    onSuccess?: () => void,
    successMessage?: string,
    showToast: boolean = true,
) => {
    const [isLoading, setIsLoading] = useState(false);

    const onSubmit = async (data: T) => {
        try {
            setIsLoading(true);
            const response = await action(data);
            handleActionResponse(response, onSuccess, successMessage, undefined, showToast);
        } catch {
            toast.error(t(MessageKeyMap.error.common));
        } finally {
            setIsLoading(false);
        }
    };

    return {
        isLoading,
        onSubmit,
    };
};
