import { inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type { DateRange, ID, Vehicle } from '../models';
import { inRange, sum } from '../utils';

export interface VehicleSummary {
  vehicle: Vehicle;
  points: number;
  feet: number;
  billed: number;
  /** Company diesel bought (paid or on credit): a real cost. */
  companyLitres: number;
  companyDiesel: number;
  /** Agent diesel: already netted off bills, shown for footage-per-litre only. */
  agentLitres: number;
  agentDiesel: number;
  /** Cash expenses tagged to the vehicle (repairs, bata, salary, EMI…), excluding diesel already counted. */
  expenses: number;
  expensesByCategory: { category: string; amount: number }[];
  profit: number;
  feetPerLitre: number;
}

/**
 * Shared figures for reports and vehicle pages, so a number reads the same
 * wherever it appears.
 */
@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly db = inject(DbService);

  vehicleSummary(vehicleId: ID, range: DateRange): VehicleSummary | undefined {
    const vehicle = this.db.vehicles.get(vehicleId);
    if (!vehicle) return undefined;

    const bills = this.db.bills.all().filter((b) => b.vehicleId === vehicleId && inRange(b.date, range));
    const fuel = this.db.fuel.all().filter((f) => f.vehicleId === vehicleId && inRange(f.date, range));
    const company = fuel.filter((f) => f.source === 'company');
    const agent = fuel.filter((f) => f.source === 'agent');
    // Diesel paid at the pump also writes a 'fuel' transaction; skip it so diesel isn't counted twice.
    const spend = this.db.transactions
      .all()
      .filter((t) => t.kind === 'out' && t.vehicleId === vehicleId && t.refType !== 'fuel' && inRange(t.date, range));

    const byCat = new Map<string, number>();
    for (const t of spend) byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);

    const billed = sum(bills, (b) => b.total);
    const companyDiesel = sum(company, (f) => f.amount);
    const expenses = sum(spend, (t) => t.amount);
    const feet = sum(bills, (b) => b.depthFt);
    const litres = sum(fuel, (f) => f.litres);

    return {
      vehicle,
      points: bills.length,
      feet,
      billed,
      companyLitres: sum(company, (f) => f.litres),
      companyDiesel,
      agentLitres: sum(agent, (f) => f.litres),
      agentDiesel: sum(agent, (f) => f.amount),
      expenses,
      expensesByCategory: [...byCat]
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount),
      profit: billed - companyDiesel - expenses,
      feetPerLitre: litres ? feet / litres : 0,
    };
  }

  vehicleSummaries(range: DateRange): VehicleSummary[] {
    return this.db.vehicles
      .all()
      .map((v) => this.vehicleSummary(v.id, range)!)
      .filter(Boolean);
  }
}
