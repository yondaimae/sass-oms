export interface IValidationError {
    field: string;
    message: string;
}

export class ValidationErrorHandler {
    static hasErrors(response: any): boolean {
        return response && !response.success && response.errors && Array.isArray(response.errors);
    }

    static formatZodIssues(issues: any[] | undefined): IValidationError[] {
        if (!issues || !Array.isArray(issues) || issues.length === 0) {
            return [];
        }
        // Group errors by field
        const errorsByField = new Map<string, any[]>();

        issues.forEach((issue: any) => {
            const fieldPath = Array.isArray(issue.path)
                ? issue.path.join('.')
                : String(issue.path);

            if (!errorsByField.has(fieldPath)) {
                errorsByField.set(fieldPath, []);
            }
            errorsByField.get(fieldPath)!.push(issue);
        });

        // สำหรับแต่ละ field ให้เลือก error ที่สำคัญที่สุด
        const result: IValidationError[] = [];

        errorsByField.forEach((issues, field) => {
            const selectedIssue = issues[0];

            // ถ้า field คือ password ให้เลือก error ที่ไม่ใช่ "required"
            // if (field === 'password') {
            //     const lengthError = issues.find(
            //         issue => issue.code === 'too_small' && issue.minimum !== 1
            //     );
            //     if (lengthError) {
            //         selectedIssue = lengthError;
            //     }
            // }

            result.push({
                field,
                message: selectedIssue.message,
            });
        });

        return result;
    }

    static getFieldErrorMap(errors: IValidationError[]): Record<string, string> {
        return errors.reduce((acc, err) => {
            acc[err.field] = err.message;
            return acc;
        }, {} as Record<string, string>);
    }
}
