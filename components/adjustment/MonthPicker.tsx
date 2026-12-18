'use client'

import {useEffect, useState} from "react";
import {Calendar, ChevronLeft, ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Popover, PopoverContent, PopoverTrigger} from "@/components/ui/popover";
import {monthOptions} from "@/app/(dashboard)/(protected)/billing/components/billing.types";

interface MonthPickerProps {
    value: string; // "YYYY-MM"
    onChange: (value: string) => void;
    disabled?: boolean;
    min?: string; // "YYYY-MM" — เดือนก่อนหน้านี้จะ disable ในปฏิทิน
    placeholder?: string;
}

export function MonthPicker({value, onChange, disabled, min, placeholder = "เลือกเดือน"}: MonthPickerProps) {
    const [open, setOpen] = useState(false);
    const [yearPart, monthPart] = value ? value.split('-') : [undefined, undefined];
    const selectedYear = Number(yearPart) || undefined;
    const selectedMonth = Number(monthPart) || undefined;
    const [viewYear, setViewYear] = useState(selectedYear ?? new Date().getFullYear());

    // เดิม viewYear ตั้งครั้งเดียวตอน mount เท่านั้น — ถ้า value เปลี่ยนจากภายนอกทีหลัง (เช่น
    // form.setValue จาก auto-default ของ endMonth) ปฏิทินจะยังค้างปีเก่าอยู่ (เช่น 9999 จาก default เดิม)
    // ต้อง sync viewYear ตาม value ทุกครั้งที่เปลี่ยน (เหมือน MonthYearPicker เดิม)
    useEffect(() => {
        if (selectedYear) setViewYear(selectedYear);
    }, [selectedYear]);

    const selectedLabel = selectedYear && selectedMonth
        ? `${monthOptions.find((m) => m.value === selectedMonth)?.label ?? ''} ${selectedYear}`
        : placeholder;

    return (
        <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    className="w-full justify-start gap-2 font-normal"
                >
                    <Calendar className="h-4 w-4 text-muted-foreground"/>
                    <span>{selectedLabel}</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-60 p-3" align="start">
                <div className="mb-3 flex items-center justify-between">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setViewYear((y) => y - 1)}
                    >
                        <ChevronLeft className="h-4 w-4"/>
                    </Button>
                    <span className="text-sm font-semibold">{viewYear}</span>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setViewYear((y) => y + 1)}
                    >
                        <ChevronRight className="h-4 w-4"/>
                    </Button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                    {monthOptions.map((m) => {
                        const ym = `${viewYear}-${String(m.value).padStart(2, '0')}`;
                        const isSelected = ym === value;
                        const isDisabled = !!min && ym < min;
                        return (
                            <Button
                                key={m.value}
                                type="button"
                                variant={isSelected ? "default" : "ghost"}
                                size="sm"
                                className="h-9 text-xs"
                                disabled={isDisabled}
                                onClick={() => {
                                    onChange(ym);
                                    setOpen(false);
                                }}
                            >
                                {m.shortLabel}
                            </Button>
                        );
                    })}
                </div>
            </PopoverContent>
        </Popover>
    );
}
