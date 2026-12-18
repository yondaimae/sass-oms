export type ItemCategory = 'BASE_RENT' | 'COMMON_EXPENSE' | 'UTILITY' | 'SUBSCRIPTION' | 'ADJUSTMENT' | 'SPECIAL_CHARGE';

export interface InvoiceItemProps {
    id?: string;
    invoiceId?: string;
    name: string;
    amount: number;
    category: ItemCategory;
    sourceId?: string | null;
    isActive?: boolean;
    reason?: string;
    referenceId?: string | null;
    actorId?: string;
    createdAt?: Date;
}
