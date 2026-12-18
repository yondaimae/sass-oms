export abstract class DomainError extends Error {
    abstract code: string;
    readonly statusCode: number;

    constructor(code: string, statusCode = 400) {
        super(code);
        this.name = this.constructor.name;
        this.statusCode = statusCode;
        Object.setPrototypeOf(this, new.target.prototype);
    }
}

export class DeleteNotSelectError extends DomainError {
    readonly code = 'error.common.deleteNotSelect';

    constructor() {
        super('error.common.deleteNotSelect', 400);
    }
}

export class PiiEncryptionKeyMissingError extends DomainError {
    readonly code = 'error.common.piiEncryptionKeyMissing';

    constructor() {
        super('error.common.piiEncryptionKeyMissing', 500);
    }
}

export class PiiEncryptionKeyInvalidError extends DomainError {
    readonly code = 'error.common.piiEncryptionKeyInvalid';

    constructor() {
        super('error.common.piiEncryptionKeyInvalid', 500);
    }
}

export class PiiCiphertextInvalidError extends DomainError {
    readonly code = 'error.common.piiCiphertextInvalid';

    constructor() {
        super('error.common.piiCiphertextInvalid', 500);
    }
}

// ciphertext v2 อ้าง key id ที่ไม่อยู่ใน key ring (หรือ PII_ENCRYPTION_KEY_ID ไม่อยู่ใน ring) — ไม่ใส่ id/ค่า key ในข้อความ
export class PiiEncryptionKeyUnknownError extends DomainError {
    readonly code = 'error.common.piiEncryptionKeyUnknown';

    constructor() {
        super('error.common.piiEncryptionKeyUnknown', 500);
    }
}

export class PiiDecryptionFailedError extends DomainError {
    readonly code = 'error.common.piiDecryptionFailed';

    constructor() {
        super('error.common.piiDecryptionFailed', 500);
    }
}
