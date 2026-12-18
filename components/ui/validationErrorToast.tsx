'use client'

import {ReactNode, useState} from "react";
import {IValidationError} from "@/server/share/libs/validation-error";
import {Button} from "@/components/ui/button";
import {t} from "i18next";
import {Check, Copy} from "lucide-react";

interface ValidationErrorToastProps {
    errors: IValidationError[];
}

export const ValidationErrorToast = ({errors}: ValidationErrorToastProps): ReactNode => {
    const formattedErrorMappingI18n = errors.map(error => {
        return {message: error.message, field: error.field}
    })
    const errorMessage = formattedErrorMappingI18n
        .map(err => `${err.field}: ${t(err.message)}`)
        .join('\n');

    return (
        <div style={{whiteSpace: 'pre-wrap'}}>
            {errorMessage}
        </div>
    );
};


export const UnExpectedErrorToast = ({
                                         traceId,
                                         errorMessage,
                                         onCloseAction
                                     }: {
    traceId: string;
    errorMessage: string;
    onCloseAction: () => void;
}) => {
    const [isCopied, setIsCopied] = useState(false);

    const handleClick = async () => {
        await navigator.clipboard.writeText(traceId);
        setIsCopied(true);

        // หน่วงเวลา 1 วินาทีก่อนปิด Toast
        setTimeout(() => {
            setIsCopied(false);
            onCloseAction(); // สั่งปิด Toast
        }, 1000);
    };

    return (
        <div className="flex flex-col gap-2 p-1">
            <span className="text-sm text-destructive">
                {t(errorMessage)}
            </span>
            <div className="flex items-center justify-between gap-2 bg-destructive-foreground p-2 rounded-md">
                <span className="font-semibold text-xs font-mono truncate flex-1">
                    {traceId}
                </span>
                <Button
                    size="sm"
                    variant="outline"
                    className="h-7 w-7 p-0"
                    onClick={handleClick}
                >
                    {isCopied ? <Check size={14} className="text-success"/> :
                        <Copy size={14} className={"text-destructive"}/>}
                </Button>
            </div>
        </div>
    );
};

export const ErrorToast = ({errorMessage}: { errorMessage: string }) => (
    <div style={{whiteSpace: 'pre-wrap'}}>
        {t(errorMessage)}
    </div>
)
