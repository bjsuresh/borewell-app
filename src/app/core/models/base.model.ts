/** Every stored record carries these fields. Dates are ISO strings. */
export type ID = string;

export interface BaseEntity {
  id: ID;
  createdAt: string;
  updatedAt: string;
}

/** Shape accepted when creating a record: the store fills id and timestamps. */
export type NewEntity<T extends BaseEntity> = Omit<T, keyof BaseEntity>;

/** Calendar day in YYYY-MM-DD form. */
export type ISODate = string;

export interface DateRange {
  from: ISODate;
  to: ISODate;
}
