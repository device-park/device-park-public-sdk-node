export interface Pool {
  id: string | null;
  name: string | null;
  isDefault: boolean | null;
  /** Whether reservation is enabled for the pool; `null` when the response omitted the field. */
  reservationEnabled?: boolean | null;
}
