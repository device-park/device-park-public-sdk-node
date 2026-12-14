import type { ReservationStatusType } from "./ReservationStatus.js";
import type { ReservationUsageType } from "./ReservationUsage.js";

/**
 * A device reservation. It belongs to the API client that created it, not to an end user.
 *
 * Times are ISO-8601 strings in UTC.
 */
export interface Reservation {
  reservationCode: string;
  deviceSerial: string | null;
  clientId: string | null;
  devicePoolId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  status: ReservationStatusType | null;
  usage: ReservationUsageType | null;
  /** `true` while the reservation window holds the device. */
  deviceReserved: boolean | null;
  createdAt: string | null;
  updatedAt: string | null;
}
