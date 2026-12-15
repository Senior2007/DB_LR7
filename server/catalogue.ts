import express from 'express';
import type { Request } from 'express';
import { administrator, currentUser } from './auth.ts';
import { audit } from './audit.ts';
import { pool, transaction } from './db.ts';
import { body, HttpError, id, text } from './http.ts';

export const catalogueRoutes = express.Router();

function itemInput(req: Request) {
  const input = body(req);
  const active = input.active ?? true;
  if (typeof active !== 'boolean') throw new HttpError(400, 'Проверьте статус позиции.');
  return {
    categoryId: id(input.categoryId),
    name: text(input.name, 'Название', 100),
    inventoryCode: text(input.inventoryCode, 'Инвентарный номер', 24).toUpperCase(),
    description: text(input.description ?? '', 'Описание', 500, false),
    active,
  };
}

catalogueRoutes.get('/categories', async (_req, res) => {
  const result = await pool.query('SELECT id, name FROM categories ORDER BY name, id');
  res.json({ categories: result.rows });
});

catalogueRoutes.get('/equipment', async (_req, res) => {
  const admin = currentUser(res).role === 'admin';
  const result = await pool.query(`
    SELECT e.id, e.category_id AS "categoryId", c.name AS "categoryName", e.name,
           e.inventory_code AS "inventoryCode", e.description, e.active, e.created_at AS "createdAt",
           e.active AND NOT EXISTS (
             SELECT 1 FROM loans l WHERE l.equipment_id = e.id AND l.returned_at IS NULL
           ) AS available
    FROM equipment_items e JOIN categories c ON c.id = e.category_id
    WHERE $1::boolean OR e.active
    ORDER BY e.inventory_code, e.id`, [admin]);
  res.json({ equipment: result.rows });
});

catalogueRoutes.post('/equipment', async (req, res) => {
  const actor = administrator(res);
  const item = itemInput(req);
  const equipmentId = await transaction(async (client) => {
    const result = await client.query<{ id: number }>(`
      INSERT INTO equipment_items (category_id, name, inventory_code, description, active)
      VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [item.categoryId, item.name, item.inventoryCode, item.description, item.active]);
    const equipmentId = result.rows[0].id;
    await audit(client, actor, 'equipment.create', { type: 'equipment', id: equipmentId },
      { name: item.name, inventoryCode: item.inventoryCode });
    return equipmentId;
  });
  res.status(201).json({ id: equipmentId });
});

catalogueRoutes.put('/equipment/:id', async (req, res) => {
  const actor = administrator(res);
  const equipmentId = id(req.params.id);
  const item = itemInput(req);
  await transaction(async (client) => {
    const current = await client.query('SELECT id FROM equipment_items WHERE id = $1 FOR UPDATE', [equipmentId]);
    if (!current.rowCount) throw new HttpError(404, 'Позиция не найдена.');
    if (!item.active) {
      const open = await client.query(`SELECT 1 FROM loans WHERE equipment_id = $1 AND returned_at IS NULL`, [equipmentId]);
      if (open.rowCount) throw new HttpError(409, 'Сначала оформите возврат этой позиции.');
    }
    await client.query(`
      UPDATE equipment_items
      SET category_id = $2, name = $3, inventory_code = $4, description = $5, active = $6
      WHERE id = $1`, [equipmentId, item.categoryId, item.name, item.inventoryCode, item.description, item.active]);
    await audit(client, actor, 'equipment.update', { type: 'equipment', id: equipmentId },
      { name: item.name, inventoryCode: item.inventoryCode, active: item.active });
  });
  res.sendStatus(204);
});

catalogueRoutes.delete('/equipment/:id', async (req, res) => {
  const actor = administrator(res);
  const equipmentId = id(req.params.id);
  await transaction(async (client) => {
    const result = await client.query<{ name: string; inventoryCode: string }>(`
      DELETE FROM equipment_items WHERE id = $1 RETURNING name, inventory_code AS "inventoryCode"`, [equipmentId]);
    if (!result.rows[0]) throw new HttpError(404, 'Позиция не найдена.');
    await audit(client, actor, 'equipment.delete', { type: 'equipment', id: equipmentId }, result.rows[0]);
  });
  res.sendStatus(204);
});

catalogueRoutes.get('/loans', async (_req, res) => {
  const actor = currentUser(res);
  const result = await pool.query(`
    SELECT l.id, l.equipment_id AS "equipmentId", e.name AS "equipmentName", e.inventory_code AS "inventoryCode",
           l.borrower_id AS "borrowerId", l.borrower_name AS "borrowerName", l.issued_at AS "issuedAt",
           l.due_at AS "dueAt", l.returned_at AS "returnedAt"
    FROM loans l JOIN equipment_items e ON e.id = l.equipment_id
    WHERE $1::boolean OR l.borrower_id = $2
    ORDER BY l.issued_at DESC, l.id DESC`, [actor.role === 'admin', actor.id]);
  res.json({ loans: result.rows });
});

catalogueRoutes.post('/loans', async (req, res) => {
  const actor = currentUser(res);
  const input = body(req);
  const equipmentId = id(input.equipmentId);
  const borrowerId = input.borrowerId == null ? actor.id : id(input.borrowerId);
  if (actor.role !== 'admin' && borrowerId !== actor.id) {
    throw new HttpError(403, 'Вы можете оформить выдачу только на себя.');
  }
  const dueAt = new Date(typeof input.dueAt === 'string' ? input.dueAt : '');
  if (!Number.isFinite(dueAt.getTime()) || dueAt.getTime() <= Date.now()) {
    throw new HttpError(400, 'Срок возврата должен быть в будущем.');
  }

  const loanId = await transaction(async (client) => {
    const borrowers = await client.query<{ name: string }>(`
      SELECT display_name AS name FROM app_users WHERE id = $1 FOR KEY SHARE`, [borrowerId]);
    const borrower = borrowers.rows[0];
    if (!borrower) throw new HttpError(404, 'Пользователь не найден.');
    const items = await client.query<{ active: boolean; name: string }>(`
      SELECT active, name FROM equipment_items WHERE id = $1 FOR UPDATE`, [equipmentId]);
    const item = items.rows[0];
    if (!item?.active) throw new HttpError(404, 'Позиция недоступна для выдачи.');
    const result = await client.query<{ id: number }>(`
      INSERT INTO loans (equipment_id, borrower_id, borrower_name, due_at)
      VALUES ($1, $2, $3, $4) RETURNING id`, [equipmentId, borrowerId, borrower.name, dueAt]);
    const loanId = result.rows[0].id;
    await audit(client, actor, 'loan.issue', { type: 'loan', id: loanId },
      { equipmentId, name: item.name, borrowerName: borrower.name, dueAt: dueAt.toISOString() });
    return loanId;
  });
  res.status(201).json({ id: loanId });
});

catalogueRoutes.patch('/loans/:id/return', async (req, res) => {
  const actor = currentUser(res);
  const loanId = id(req.params.id);
  await transaction(async (client) => {
    const result = await client.query<{ equipmentId: number; borrowerName: string; name: string }>(`
      UPDATE loans l SET returned_at = now() FROM equipment_items e
      WHERE l.id = $1 AND l.returned_at IS NULL AND e.id = l.equipment_id
        AND ($2::boolean OR l.borrower_id = $3)
      RETURNING l.equipment_id AS "equipmentId", l.borrower_name AS "borrowerName", e.name`,
      [loanId, actor.role === 'admin', actor.id]);
    if (!result.rows[0]) throw new HttpError(404, 'Открытая выдача не найдена.');
    await audit(client, actor, 'loan.return', { type: 'loan', id: loanId }, result.rows[0]);
  });
  res.sendStatus(204);
});
