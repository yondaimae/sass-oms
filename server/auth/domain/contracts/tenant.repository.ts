export interface ITenantRepository {
    create(props: {
        name: string;
        planId: string;
        status?: 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'CANCELED';
        trialEndsAt?: Date | null;
    }): Promise<{ id: string } | null>;
}
