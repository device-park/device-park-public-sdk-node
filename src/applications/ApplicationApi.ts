import { DeviceParkHttpClient } from "../client/DeviceParkHttpClient.js";
import { JsonMapper } from "../core/json/JsonMapper.js";
import type { Readable } from "node:stream";
import type { PageDto } from "../model/common/PageDto.js";
import type { Application } from "../model/applications/Application.js";
import {
  ApplicationPaginationRequestBuilder,
  type ApplicationPaginationRequest
} from "../model/applications/ApplicationPaginationRequest.js";
import { DeviceParkConfigError, DeviceParkHttpError } from "../sdk/errors/index.js";
import type { ApplicationInstallResult } from "../model/applications/ApplicationInstallResult.js";
import { ApplicationInstallException } from "./ApplicationInstallException.js";
import { createPaginationQuery } from "../sdk/core/requestMapping.js";

const APPLICATION_PATH = "/storage/api/v1/public/applications";
const DEVICE_PATH = "/management/api/v1/public/devices";

/** Covers the longest server-side installation (signing and upload to the device). */
const INSTALL_TIMEOUT_MS = 15 * 60 * 1000;

/** The storage API serializes the size as `size_in_bytes`; expose it as `sizeInBytes` like the Java SDK model. */
function normalizeApplication(application: Application): Application {
  const raw = application as Application & { size_in_bytes?: number | null };
  const { size_in_bytes: sizeInBytes, ...rest } = raw;
  return { ...rest, sizeInBytes: rest.sizeInBytes ?? sizeInBytes ?? null };
}

/**
 * Application API service.
 *
 * Base paths:
 * - `/storage/api/v1/public/applications`
 * - `/management/api/v1/public/devices/{serial}/apps` (install)
 */
export class ApplicationApi {
  private readonly deviceParkHttpClient: DeviceParkHttpClient;

  public constructor(deviceParkHttpClient: DeviceParkHttpClient) {
    this.deviceParkHttpClient = deviceParkHttpClient;
  }

  /**
   * Lists uploaded applications with pagination and sorting options.
   */
  public async list(request?: ApplicationPaginationRequest): Promise<PageDto<Application>> {
    const nextRequest = request ?? new ApplicationPaginationRequestBuilder().build();
    const response = await this.deviceParkHttpClient.get(
      APPLICATION_PATH,
      createPaginationQuery(nextRequest)
    );

    const page = JsonMapper.fromJson<PageDto<Application>>(response);
    return { ...page, data: page.data.map(normalizeApplication) };
  }

  /**
   * Uploads an application as `application/octet-stream`.
   *
   * The provided version must be non-empty and at most 50 characters.
   */
  public async upload(
    fileStream: NodeJS.ReadableStream | ReadableStream,
    fileName: string,
    version: string,
    imageInjection = false
  ): Promise<Application> {
    if (!fileName?.trim()) {
      throw new DeviceParkConfigError("fileName cannot be empty");
    }

    if (!version?.trim()) {
      throw new DeviceParkConfigError("version cannot be empty");
    }

    if (version.length > 50) {
      throw new DeviceParkConfigError("version length must be at most 50 characters");
    }

    const response = await this.deviceParkHttpClient.postStream(APPLICATION_PATH, fileStream, {
      "file-name": fileName,
      version,
      "image-injection": String(imageInjection)
    });

    return normalizeApplication(JsonMapper.fromJson<Application>(response));
  }

  /**
   * Downloads the application file as an `application/octet-stream`.
   *
   * The caller owns the returned stream and must consume or destroy it. Only an application owned by the
   * authenticated client can be downloaded.
   *
   * @example
   * await pipeline(await client.applications().download(fileKey), createWriteStream("app.apk"));
   */
  public async download(fileKey: string): Promise<Readable> {
    if (!fileKey?.trim()) {
      throw new DeviceParkConfigError("fileKey cannot be empty");
    }

    return this.deviceParkHttpClient.getStream(`${APPLICATION_PATH}/${encodeURIComponent(fileKey)}`, {
      accept: "application/octet-stream"
    });
  }

  /**
   * Deletes an application and its revisions by file key.
   */
  public async delete(fileKey: string): Promise<void> {
    if (!fileKey?.trim()) {
      throw new DeviceParkConfigError("fileKey cannot be empty");
    }

    await this.deviceParkHttpClient.delete(`${APPLICATION_PATH}/${encodeURIComponent(fileKey)}`);
  }

  /**
   * Installs an uploaded APK or IPA on a private device of the client, without starting a session.
   *
   * The server picks the installation method. The call resolves when the installation has finished,
   * which can take several minutes, and waits up to 15 minutes regardless of the client's configured
   * timeout. Giving up does not cancel the installation on the server. To install on several devices,
   * call it once per device.
   *
   * @param deviceSerial serial number of the target device
   * @param fileKey key of an application uploaded by this client
   * @throws DeviceParkConfigError if an argument is blank
   * @throws ApplicationInstallException if the server refused or failed the installation
   */
  public async install(deviceSerial: string, fileKey: string): Promise<ApplicationInstallResult> {
    if (!deviceSerial?.trim()) {
      throw new DeviceParkConfigError("deviceSerial cannot be empty");
    }
    if (!fileKey?.trim()) {
      throw new DeviceParkConfigError("fileKey cannot be empty");
    }

    // Authenticate first, so that a rejected credential is not reported as a failed installation.
    await this.deviceParkHttpClient.currentAccessToken();

    try {
      const response = await this.deviceParkHttpClient.postAwaiting(
        `${DEVICE_PATH}/${encodeURIComponent(deviceSerial)}/apps`,
        { fileKey },
        INSTALL_TIMEOUT_MS
      );
      return JsonMapper.fromJson<ApplicationInstallResult>(response);
    } catch (error) {
      if (error instanceof DeviceParkHttpError) {
        throw new ApplicationInstallException(error.status, error.body, { cause: error });
      }
      throw error;
    }
  }
}
