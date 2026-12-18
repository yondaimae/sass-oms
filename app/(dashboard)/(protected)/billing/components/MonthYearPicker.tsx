'use client'

import {useState} from "react";
import {CalendarDays, ChevronLeft, ChevronRight} from "lucide-react";
import {Popover, PopoverContent, PopoverTrigger} from "@/components/ui/popover";
import {Button} from "@/components/ui/button";
import {monthOptions} from "./billing.types";

interface MonthYearPickerProps {
    month: number;
    year: number;
    onChange: (month: number, year: number) => void;
    triggerClassName?: string;
}

// Popover + month-grid (4 คอลัมน์ × 3 แถว) + year navigation — ไม่มี day-level picker เพราะทุกจุดที่ใช้ตัวนี้
// สนใจแค่เดือน/ปี ไม่สนใจวันจริง (เดิม AuditReportMonthFilterCard ใช้ react-day-picker แบบเลือกวันแล้ว derive
// month/year ทิ้งวันไป ซึ่งสร้างความสับสนให้ผู้ใช้เปล่าๆ — ย้าย logic เดิมจาก CycleFilterCard.tsx มาไว้ที่นี่
// เพื่อใช้ร่วมกันทั้ง /billing (CycleFilterCard), /billing/report และ /billing/audit-log
// (AuditReportMonthFilterCard))
export function MonthYearPicker({month, year, onChange, triggerClassName}: MonthYearPickerProps) {
    const [open, setOpen] = useState(false);
    const [pickerYear, setPickerYear] = useState(year);

    const handleOpenChange = (next: boolean) => {
        if (next) setPickerYear(year);
        setOpen(next);
    };

    const handleSelect = (m: number) => {
        onChange(m, pickerYear);
        setOpen(false);
    };

    const label = monthOptions.find((m) => m.value === month)?.label ?? '';

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <Button variant="outline" className={triggerClassName ?? "gap-2 font-normal"}>
                    <CalendarDays className="h-4 w-4 text-muted-foreground"/>
                    <span>{label} {year}</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-3" align="start">
                <div className="mb-3 flex items-center justify-between">
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label="ปีก่อนหน้า"
                        onClick={() => setPickerYear((y) => y - 1)}
                    >
                        <ChevronLeft className="h-4 w-4"/>
                    </Button>
                    <span className="text-sm font-semibold">{pickerYear}</span>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label="ปีถัดไป"
                        onClick={() => setPickerYear((y) => y + 1)}
                    >
                        <ChevronRight className="h-4 w-4"/>
                    </Button>
                </div>

                <div className="grid grid-cols-4 gap-1">
                    {monthOptions.map((m) => {
                        const isSelected = m.value === month && pickerYear === year;
                        return (
                            <Button
                                key={m.value}
                                variant={isSelected ? "default" : "ghost"}
                                size="sm"
                                className="h-8 text-xs"
                                onClick={() => handleSelect(m.value)}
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
