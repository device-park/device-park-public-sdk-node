/**
 * Settings of a device pool owned by the authenticated client.
 *
 * Later pool settings are added as fields on this object. The current field is whether reservation is enabled.
 */
export interface PoolSettings {
  /** Whether devices in the pool can be reserved; `null` when the response omitted the field. */
  reservationEnabled: boolean | null;
}
