import {DomainError} from "@/server/share/domain/errors/domain.error";

const NORMALIZED_CODE_MAP: Record<string, string> = {
    'error.auth.unauthorized': 'AUTH_INVALID_CREDENTIALS',
};

export const EXPECTED_CODES = new Set(['AUTH_INVALID_CREDENTIALS']);

export type ErrorType = 'domain' | 'unexpected';

export const buildErrorMeta = (error: unknown): {
    isExpected: boolean;
    code?: string;
    type: ErrorType;
} => {
    const isExpected = error instanceof DomainError;
    const rawCode = isExpected ? error.code : undefined;
    const normalizedCode = rawCode ? (NORMALIZED_CODE_MAP[rawCode] ?? rawCode) : undefined;

    return {
        isExpected,
        code: normalizedCode,
        type: isExpected ? 'domain' : 'unexpected',
    };
};
