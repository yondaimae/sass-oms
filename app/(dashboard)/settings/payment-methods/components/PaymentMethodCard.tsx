import {MoreHorizontal, Pencil, Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Card, CardContent} from "@/components/ui/card";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";
import {paymentTypeLabel, QrThumbnail, StatusBadge} from "./paymentMethodDisplay";

// K17 — การ์ดมือถือ 1 ใบต่อ 1 ช่องทาง (ตารางเป็นของ desktop) pattern เดียวกับ SpecialChargeCard
// ดู docs/feature/settings/k17-payment-methods-mobile.md ข้อ 1
export function PaymentMethodCard({item, onEdit, onDelete}: {
    item: IResponsePaymentMethod;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const detail = item.type === 'PROMPTPAY_QR' ? item.promptPayId : item.bankName;
    return (
        <Card className="gap-0 overflow-hidden py-0" data-testid="payment-method-card">
            <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                        <QrThumbnail item={item}/>
                        <div className="min-w-0 space-y-1">
                            <p className="truncate font-semibold text-foreground">{item.label}</p>
                            <p className="text-sm text-muted-foreground break-all">
                                {paymentTypeLabel(item.type)}{detail ? ` · ${detail}` : ''}
                            </p>
                            {item.type === 'BANK_TRANSFER' && (
                                <p className="text-xs text-muted-foreground break-all">
                                    {item.accountName} · {item.accountNumber}
                                </p>
                            )}
                            <StatusBadge status={item.isActive}/>
                        </div>
                    </div>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                                <MoreHorizontal className="h-4 w-4"/>
                                <span className="sr-only">Open menu</span>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={onEdit}>
                                <Pencil className="mr-2 h-4 w-4"/>
                                แก้ไข
                            </DropdownMenuItem>
                            <DropdownMenuSeparator/>
                            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={onDelete}>
                                <Trash2 className="mr-2 h-4 w-4"/>
                                ลบ
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </CardContent>
        </Card>
    )
}
