import { DeviceParkHttpClient } from "../client/DeviceParkHttpClient.js";
import { JsonMapper } from "../core/json/JsonMapper.js";
import type { PageDto } from "../model/common/PageDto.js";
import { SearchOperation } from "../model/common/SearchOperation.js";
import type { DeviceReservationRequest } from "../model/reservations/DeviceReservationRequest.js";
import type { Reservation } from "../model/reservations/Reservation.js";
import { ReservationFilter } from "../model/reservations/ReservationFilter.js";
import {
  ReservationSearchRequestBuilder,
  type ReservationSearchRequest
} from "../model/reservations/ReservationSearchRequest.js";
import { DeviceParkConfigError } from "../sdk/errors/index.js";
import { createPaginationQuery } from "../sdk/core/requestMapping.js";

const RESERVATION_PATH = "/allocation/api/v1/public/reservations";

/**
 * Reservation API service. A reservation holds a device for the client during a future time
 * window; while it is active the device can only be allocated with its `reservationCode`.
 *
 * Base path: `/allocation/api/v1/public/reservations`
 */
export class ReservationApi {
  private readonly deviceParkHttpClient: DeviceParkHttpClient;

  public constructor(deviceParkHttpClient: DeviceParkHttpClient) {
    this.deviceParkHttpClient = deviceParkHttpClient;
  }

  /**
   * Creates a reservation. A rejected request throws a `DeviceParkHttpError` whose response body
   * carries the server's `RESERVATION_ERR*` code.
   */
  public async create(request: DeviceReservationRequest): Promise<Reservation> {
    if (!request) {
      throw new DeviceParkConfigError("request is required");
    }
    if (!request.deviceSerial?.trim()) {
      throw new DeviceParkConfigError("deviceSerial cannot be empty");
    }
    if (!request.devicePoolId?.trim()) {
      throw new DeviceParkConfigError("devicePoolId cannot be empty");
    }
    if (!request.startsAt || !request.endsAt) {
      throw new DeviceParkConfigError("startsAt and endsAt are required");
    }

    const response = await this.deviceParkHttpClient.post(RESERVATION_PATH, request);
    return JsonMapper.fromJson<Reservation>(response);
  }

  /**
   * Lists the client's reservations with pagination and filters.
   */
  public async list(request?: ReservationSearchRequest): Promise<PageDto<Reservation>> {
    const nextRequest = request ?? new ReservationSearchRequestBuilder().build();
    // A Date is sent as ISO-8601 UTC, the only date format the server accepts.
    const filters = nextRequest.filters.map((filter) =>
      filter.value instanceof Date ? { ...filter, value: filter.value.toISOString() } : filter
    );
    const response = await this.deviceParkHttpClient.get(
      RESERVATION_PATH,
      createPaginationQuery({ sorting: nextRequest.sorting, filters })
    );

    return JsonMapper.fromJson<PageDto<Reservation>>(response);
  }

  /**
   * Returns the first page of the reservations of a device, newest first.
   */
  public async listBySerial(deviceSerial: string): Promise<PageDto<Reservation>> {
    if (!deviceSerial?.trim()) {
      throw new DeviceParkConfigError("deviceSerial cannot be empty");
    }

    return this.list(
      new ReservationSearchRequestBuilder()
        .addFilter(ReservationFilter.SERIAL, deviceSerial, SearchOperation.EQUAL)
        .build()
    );
  }

  /**
   * Returns the reservation with the given code, as a page.
   */
  public async listByCode(reservationCode: string): Promise<PageDto<Reservation>> {
    if (!reservationCode?.trim()) {
      throw new DeviceParkConfigError("reservationCode cannot be empty");
    }

    return this.list(
      new ReservationSearchRequestBuilder()
        .addFilter(ReservationFilter.RESERVATION_CODE, reservationCode, SearchOperation.EQUAL)
        .build()
    );
  }

  /**
   * Cancels a `SCHEDULED` reservation.
   */
  public async cancel(reservationCode: string): Promise<void> {
    if (!reservationCode?.trim()) {
      throw new DeviceParkConfigError("reservationCode cannot be empty");
    }

    await this.deviceParkHttpClient.delete(`${RESERVATION_PATH}/${encodeURIComponent(reservationCode)}`);
  }
}
