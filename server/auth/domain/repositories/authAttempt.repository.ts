import {AuthAttemptScope} from "@/server/auth/domain/services/authRateLimit.service";

// Owned entirely by the auth domain (same reasoning as IPasswordResetAttemptRepository — no other domain
// implements or calls it). Implementations MUST be bound to a top-level client, never a transaction client:
// sign-up runs inside a unit-of-work, and an attempt written through `tx` would roll back together with a
// failed sign-up, letting an attacker retry without limit.
export interface IAuthAttemptRepository {
    count(scope: AuthAttemptScope, key: string, windowMinutes: number): Promise<number>;

    record(scope: AuthAttemptScope, key: string): Promise<void>;

    clear(scope: AuthAttemptScope, key: string): Promise<void>;

    deleteOlderThan(cutoff: Date): Promise<number>;
}
