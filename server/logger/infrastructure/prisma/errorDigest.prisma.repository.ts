import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {ErrorDigestGroup, ErrorDigestSummary, IErrorDigestRepository} from "@/server/logger/domain/repositories/errorDigest.repository";

// สรุป ErrorLog ด้วย SQL ครั้งเดียวต่อส่วน (GROUP BY ใน DB ไม่ดึงทุกแถวมานับใน JS) — แถวเก่าที่ is_expected เป็น null ไม่ถูกนับ
// ดู docs/feature/logger/error-digest-email.md
export class ErrorDigestPrismaRepository implements IErrorDigestRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    async summarizeSince(since: Date, limit: number): Promise<ErrorDigestSummary> {
        const [totals] = await this.client.$queryRaw<{ unexpected: number; expected: number; groups: number }[]>`
            SELECT count(*) FILTER (WHERE is_expected = false)::int                              AS unexpected,
                   count(*) FILTER (WHERE is_expected = true)::int                               AS expected,
                   count(DISTINCT (action, layer, message)) FILTER (WHERE is_expected = false)::int AS groups
            FROM logger."ErrorLog"
            WHERE created_at >= ${since}`;
        const groups = totals.unexpected === 0 ? [] : await this.client.$queryRaw<ErrorDigestGroup[]>`
            SELECT action,
                   layer,
                   message,
                   count(*)::int                                     AS count,
                   max(created_at)                                   AS "lastSeenAt",
                   (array_agg(trace_id ORDER BY created_at DESC))[1] AS "exampleTraceId"
            FROM logger."ErrorLog"
            WHERE created_at >= ${since}
              AND is_expected = false
            GROUP BY action, layer, message
            ORDER BY count DESC, "lastSeenAt" DESC
            LIMIT ${limit}`;
        return {unexpectedTotal: totals.unexpected, expectedTotal: totals.expected, groupCount: totals.groups, groups};
    }
}
