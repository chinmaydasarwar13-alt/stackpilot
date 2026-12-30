import { prisma } from './db.js';

export interface AuditInput {
  userId?: string | null;
  action: string;
  status: 'SUCCESS' | 'DENIED' | 'FORBIDDEN' | 'ERROR';
  ip?: string | null;
  detail?: string | null;
}

/**
 * Persists an audit trail event safely without crashing the caller request on logging errors.
 */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditEvent.create({
      data: {
        userId: input.userId ?? null,
        action: input.action.slice(0, 120),
        status: input.status,
        ip: input.ip ? input.ip.slice(0, 64) : null,
        detail: input.detail ? input.detail.slice(0, 500) : null,
      },
    });
  } catch (err) {
    console.warn(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'warn',
        message: 'audit_write_failed',
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}
