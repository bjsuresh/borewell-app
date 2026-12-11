import { checkPassword, cleanName, normalisePhone, type Role, ROLES, type User } from './auth.ts';
import { hashSecret } from './crypto.ts';
import { type Db, inTransaction, type Pool } from './db.ts';
import { ApiError, badRequest } from './errors.ts';

export interface StaffLogin {
  id: string;
  name: string;
  phone: string;
  role: Role;
  employeeId: string | null;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

const COLUMNS = `id, name, phone, role, employee_id AS "employeeId", active,
  must_change_password AS "mustChangePassword", last_login_at AS "lastLoginAt"`;

/** Sign-ins for the company's staff. Every call is made by the owner (checked by the route). */
export class UserService {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async list(owner: User): Promise<StaffLogin[]> {
    const { rows } = await this.pool.query<StaffLogin>(
      `SELECT ${COLUMNS} FROM users WHERE company_id = $1 ORDER BY role = 'owner' DESC, active DESC, name`,
      [owner.companyId],
    );
    return rows;
  }

  /** The owner sets a first password and tells the person; they must replace it when they sign in. */
  async create(owner: User, input: Record<string, unknown>): Promise<StaffLogin> {
    const name = cleanName(input['name'], 'the name');
    const phone = normalisePhone(input['phone']);
    const role = staffRole(input['role']);
    const employeeId = await this.employee(this.pool, owner, role, input['employeeId']);
    const hash = await hashSecret(checkPassword(input['password'], phone));
    const { rows } = await this.pool.query<StaffLogin>(
      `INSERT INTO users (company_id, phone, name, role, employee_id, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, $5, $6, true) ON CONFLICT (phone) DO NOTHING RETURNING ${COLUMNS}`,
      [owner.companyId, phone, name, role, employeeId, hash],
    );
    if (!rows[0]) throw new ApiError(409, 'phone_taken', 'This mobile number already has a sign-in.');
    return rows[0];
  }

  async update(owner: User, id: string, input: Record<string, unknown>): Promise<StaffLogin> {
    if (id === owner.id) throw badRequest('Change your own details under Security');
    const passwordHash = 'password' in input ? input['password'] : undefined;
    return inTransaction(this.pool, async (db) => {
      const { rows } = await db.query<StaffLogin>(
        `SELECT ${COLUMNS} FROM users WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [id, owner.companyId],
      );
      const now = rows[0];
      if (!now) throw new ApiError(404, 'not_found', 'That sign-in no longer exists.');

      const name = 'name' in input ? cleanName(input['name'], 'the name') : now.name;
      const role = 'role' in input ? staffRole(input['role']) : now.role;
      const employeeId = await this.employee(
        db,
        owner,
        role,
        'employeeId' in input ? input['employeeId'] : now.employeeId,
      );
      const active = typeof input['active'] === 'boolean' ? input['active'] : now.active;
      const hash = passwordHash === undefined ? null : await hashSecret(checkPassword(passwordHash, now.phone));

      const saved = await db.query<StaffLogin>(
        `UPDATE users SET name = $3, role = $4, employee_id = $5, active = $6,
           password_hash = COALESCE($7, password_hash),
           must_change_password = must_change_password OR $7 IS NOT NULL
         WHERE id = $1 AND company_id = $2 RETURNING ${COLUMNS}`,
        [id, owner.companyId, name, role, employeeId, active, hash],
      );
      // A new password or a switched-off sign-in ends every session at once.
      if (hash || !active) await db.query('DELETE FROM sessions WHERE user_id = $1', [id]);
      return saved.rows[0]!;
    });
  }

  async remove(owner: User, id: string): Promise<void> {
    if (id === owner.id) throw badRequest('You can’t remove your own sign-in');
    const { rowCount } = await this.pool.query('DELETE FROM users WHERE id = $1 AND company_id = $2', [
      id,
      owner.companyId,
    ]);
    if (!rowCount) throw new ApiError(404, 'not_found', 'That sign-in no longer exists.');
  }

  /** Technicians need a staff record: it decides which jobs they can see. */
  private async employee(db: Db, owner: User, role: Role, value: unknown): Promise<string | null> {
    const id = typeof value === 'string' && value ? value : null;
    if (!id) {
      if (role === 'technician') throw badRequest('Choose which staff member this technician is');
      return null;
    }
    const { rowCount } = await db.query(
      `SELECT 1 FROM records WHERE company_id = $1 AND collection = 'employees' AND id = $2 AND NOT deleted`,
      [owner.companyId, id],
    );
    if (!rowCount) throw badRequest('That staff member is not saved on the server yet. Sync and try again.');
    return id;
  }
}

/** A company has one owner, made at sign-up. */
function staffRole(v: unknown): Role {
  if (!ROLES.includes(v as Role) || v === 'owner') throw badRequest('Choose Office or Technician');
  return v as Role;
}
