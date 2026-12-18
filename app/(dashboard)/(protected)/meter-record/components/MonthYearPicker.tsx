'use client'

import {useEffect, useState} from "react";
import {Calendar, ChevronLeft, ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Popover, PopoverContent, PopoverTrigger} from "@/components/ui/popover";
import {monthOptions} from "./meterRecord.types";

interface MonthYearPickerProps {
    month: number;
    year: number;
    onChange: (month: number, year: number) => void;
}

export function MonthYearPicker({month, year, onChange}: MonthYearPickerProps) {
    const [open, setOpen] = useState(false);
    const [viewYear, setViewYear] = useState(year);

    useEffect(() => {
        setViewYear(year);
    }, [year]);

    const selectedLabel = `${monthOptions.find((m) => m.value === month)?.label} ${year}`;

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-start gap-2 font-normal">
                    <Calendar className="h-4 w-4 text-muted-foreground"/>
                    <span>{selectedLabel}</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-60 p-3" align="start">
                <div className="mb-3 flex items-center justify-between">
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setViewYear((y) => y - 1)}
                    >
                        <ChevronLeft className="h-4 w-4"/>
                    </Button>
                    <span className="text-sm font-semibold">{viewYear}</span>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setViewYear((y) => y + 1)}
                    >
                        <ChevronRight className="h-4 w-4"/>
                    </Button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                    {monthOptions.map((m) => (
                        <Button
                            key={m.value}
                            variant={month === m.value && year === viewYear ? "default" : "ghost"}
                            size="sm"
                            className="h-9 text-xs"
                            onClick={() => {
                                onChange(m.value, viewYear);
                                setOpen(false);
                            }}
                        >
                            {m.shortLabel}
                        </Button>
                    ))}
                </div>
            </PopoverContent>
        </Popover>
    );
}
