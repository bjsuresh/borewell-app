import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type { AttendanceMark, Employee, ID, ISODate } from '../models';
import { daysInMonth, sum } from '../utils';

export interface SalaryRow {
  employee: Employee;
  present: number;
  half: number;
  absent: number;
  /** Present + half days counted as 0.5. */
  payableDays: number;
  gross: number;
  advances: number;
  paid: number;
  /** Still to pay for the month after advances and payments. */
  due: number;
}

/**
 * Salary: daily staff earn rate × payable days; monthly staff earn
 * rate × payable days ÷ days in the month. Advances given in the month are
 * deducted; payments recorded against the month settle the rest.
 */
@Injectable({ providedIn: 'root' })
export class PayrollService {
  private readonly db = inject(DbService);

  readonly activeEmployees = computed(() => this.db.employees.all().filter((e) => e.active));

  marksFor(date: ISODate): Record<ID, AttendanceMark> {
    return this.db.attendance.get(date)?.marks ?? {};
  }

  saveDay(date: ISODate, marks: Record<ID, AttendanceMark>): void {
    this.db.attendance.upsert(date, { date, marks });
  }

  /** month: YYYY-MM */
  salarySheet(month: string): SalaryRow[] {
    const days = this.db.attendance.all().filter((a) => a.date.startsWith(month));
    const txns = this.db.transactions.all();
    const dim = daysInMonth(month);

    return this.db.employees.all().map((employee) => {
      let present = 0;
      let half = 0;
      let absent = 0;
      for (const d of days) {
        const m = d.marks[employee.id];
        if (m === 'P') present++;
        else if (m === 'H') half++;
        else if (m === 'A') absent++;
      }
      const payableDays = present + half / 2;
      const gross = Math.round(
        employee.payType === 'daily' ? payableDays * employee.rate : (employee.rate * payableDays) / dim,
      );
      const mine = txns.filter((t) => t.employeeId === employee.id && t.kind === 'out');
      const advances = sum(
        mine.filter((t) => t.refType === 'advance' && t.date.startsWith(month)),
        (t) => t.amount,
      );
      const paid = sum(
        mine.filter((t) => t.refType === 'salary' && t.note === `Salary ${month}`),
        (t) => t.amount,
      );
      return {
        employee,
        present,
        half,
        absent,
        payableDays,
        gross,
        advances,
        paid,
        due: Math.max(0, gross - advances - paid),
      };
    });
  }

  paySalary(employee: Employee, month: string, amount: number, accountId: ID, date: ISODate): void {
    this.db.transactions.add({
      date,
      kind: 'out',
      amount,
      accountId,
      category: 'Salary',
      employeeId: employee.id,
      vehicleId: employee.vehicleId,
      refType: 'salary',
      note: `Salary ${month}`,
    });
  }

  giveAdvance(employee: Employee, amount: number, accountId: ID, date: ISODate, note?: string): void {
    this.db.transactions.add({
      date,
      kind: 'out',
      amount,
      accountId,
      category: 'Salary advance',
      employeeId: employee.id,
      vehicleId: employee.vehicleId,
      refType: 'advance',
      note,
    });
  }
}
