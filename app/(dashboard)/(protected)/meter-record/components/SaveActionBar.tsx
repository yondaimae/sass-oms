'use client'

import {Save} from "lucide-react";
import {Button} from "@/components/ui/button";

interface SaveActionBarProps {
    filledCount: number;
    totalRooms: number;
    isSaving: boolean;
    canSave: boolean;
    isBillingLocked: boolean;
}

export function SaveActionBar({filledCount, totalRooms, isSaving, canSave, isBillingLocked}: SaveActionBarProps) {
    return (
        <div className="fixed inset-x-0 bottom-0 border-t border-border bg-card p-4 sm:static sm:mt-6 sm:border-t-0 sm:bg-transparent sm:p-0 lg:pl-64">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:pl-0">
                <div className="hidden text-sm text-muted-foreground sm:block">
                    <span className="font-medium text-foreground">{filledCount}</span> จาก {totalRooms} ห้องกรอกครบตามตัวกรอง
                </div>
                {!isBillingLocked && (
                    <Button
                        type="submit"
                        size="lg"
                        disabled={!canSave}
                        className="w-full bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] sm:w-auto"
                    >
                        {isSaving ? (
                            <>
                                <span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>
                                กำลังบันทึก...
                            </>
                        ) : (
                            <>
                                <Save className="mr-2 h-4 w-4"/>
                                บันทึก Meter
                            </>
                        )}
                    </Button>
                )}
            </div>
        </div>
    );
}
