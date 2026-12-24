import { DeviceParkConfigError } from "../../sdk/errors/index.js";

export interface DeviceReservationRequest {
  deviceSerial: string;
  /** Pool of the client that contains the device and has reservation enabled. */
  devicePoolId: string;
  startsAt: Date | string;
  /** Exclusive end of the window. */
  endsAt: Date | string;
}

/**
 * Builder for a device reservation request.
 *
 * The server rejects a window that starts in the past, ends more than 10 days ahead, is longer
 * than the pool's max allocation duration or overlaps another scheduled reservation of the device.
 */
export class DeviceReservationRequestBuilder {
  private readonly request: Partial<DeviceReservationRequest> = {};

  public deviceSerial(deviceSerial: string): this {
    this.request.deviceSerial = deviceSerial;
    return this;
  }

  public devicePoolId(devicePoolId: string): this {
    this.request.devicePoolId = devicePoolId;
    return this;
  }

  public startsAt(startsAt: Date | string): this {
    this.request.startsAt = startsAt;
    return this;
  }

  public endsAt(endsAt: Date | string): this {
    this.request.endsAt = endsAt;
    return this;
  }

  public build(): DeviceReservationRequest {
    const { deviceSerial, devicePoolId, startsAt, endsAt } = this.request;

    if (!deviceSerial?.trim()) {
      throw new DeviceParkConfigError("deviceSerial cannot be empty");
    }
    if (!devicePoolId?.trim()) {
      throw new DeviceParkConfigError("devicePoolId cannot be empty");
    }
    if (!startsAt || !endsAt) {
      throw new DeviceParkConfigError("startsAt and endsAt are required");
    }

    return { deviceSerial, devicePoolId, startsAt, endsAt };
  }
}
