/**
 * Lifecycle status of a device reservation. Only a `SCHEDULED` reservation can be cancelled.
 */
export const ReservationStatus = {
  SCHEDULED: "SCHEDULED",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED"
} as const;

export type ReservationStatusType = (typeof ReservationStatus)[keyof typeof ReservationStatus];
