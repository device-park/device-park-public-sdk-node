import type { SearchOperationType } from "../common/SearchOperation.js";
import type { ReservationFilter } from "./ReservationFilter.js";

export interface ReservationFilterRequest {
  key: (typeof ReservationFilter)[keyof typeof ReservationFilter];
  value: unknown;
  operation: SearchOperationType;
}
