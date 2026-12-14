/**
 * Whether an allocation was ever started with the reservation's code.
 */
export const ReservationUsage = {
  NOT_USED: "NOT_USED",
  USED: "USED"
} as const;

export type ReservationUsageType = (typeof ReservationUsage)[keyof typeof ReservationUsage];
