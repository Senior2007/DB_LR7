import type { Pool, PoolClient } from 'pg';

export const auditActions = [
  'auth.login', 'auth.login_failed', 'auth.logout', 'user.create', 'user.delete',
  'equipment.create', 'equipment.update', 'equipment.delete', 'loan.issue', 'loan.return',
] as const;

export async function audit(
  client: Pool | PoolClient,
  actor: { id: number | null; displayName: string },
  action: typeof auditActions[number],
  entity: { type: 'user' | 'equipment' | 'loan'; id: number | null },
  details: Record<string, unknown> = {},
) {
  await client.query(`
    INSERT INTO audit_events (actor_id, actor_name, action, entity_type, entity_id, details)
    VALUES ($1, $2, $3, $4, $5, $6)`,
    [actor.id, actor.displayName, action, entity.type, entity.id, JSON.stringify(details)]);
}
