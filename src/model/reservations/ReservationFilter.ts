/**
 * Filter fields of the reservation list. Results are always limited to the client's own reservations.
 *
 * `STARTS_AT` and `ENDS_AT` take a `Date` (or an ISO-8601 UTC string) and are used with
 * `GREATER_THAN` or `LESS_THAN`.
 */
export const ReservationFilter = {
  SERIAL: "SERIAL",
  RESERVATION_CODE: "RESERVATION_CODE",
  STATUS: "STATUS",
  USAGE: "USAGE",
  STARTS_AT: "STARTS_AT",
  ENDS_AT: "ENDS_AT"
} as const;
