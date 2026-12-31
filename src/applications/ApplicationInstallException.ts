import { DeviceParkHttpError } from "../sdk/errors/index.js";

/** Why an application could not be installed. */
export const ApplicationInstallError = {
  DEVICE_NOT_FOUND: "DEVICE_NOT_FOUND",
  PUBLIC_DEVICE_NOT_SUPPORTED: "PUBLIC_DEVICE_NOT_SUPPORTED",
  DEVICE_OFFLINE: "DEVICE_OFFLINE",
  DEVICE_BUSY: "DEVICE_BUSY",
  PLATFORM_MISMATCH: "PLATFORM_MISMATCH",
  APPLICATION_NOT_FOUND: "APPLICATION_NOT_FOUND",
  DEVICE_NOT_PROVISIONED: "DEVICE_NOT_PROVISIONED",
  APPLICATION_METADATA_MISSING: "APPLICATION_METADATA_MISSING",
  SIGNING_FAILED: "SIGNING_FAILED",
  INSTALLATION_FAILED: "INSTALLATION_FAILED",
  TIMEOUT: "TIMEOUT",
  /** The server answered with something that is not part of the install contract. */
  UNKNOWN: "UNKNOWN"
} as const;

export type ApplicationInstallErrorType =
  (typeof ApplicationInstallError)[keyof typeof ApplicationInstallError];

const ERRORS_BY_CODE: ReadonlyMap<string, ApplicationInstallErrorType> = new Map([
  ["APP_INSTALL_ERR001", ApplicationInstallError.DEVICE_NOT_FOUND],
  ["APP_INSTALL_ERR002", ApplicationInstallError.PUBLIC_DEVICE_NOT_SUPPORTED],
  ["APP_INSTALL_ERR003", ApplicationInstallError.DEVICE_OFFLINE],
  ["APP_INSTALL_ERR004", ApplicationInstallError.DEVICE_BUSY],
  ["APP_INSTALL_ERR005", ApplicationInstallError.PLATFORM_MISMATCH],
  ["APP_INSTALL_ERR006", ApplicationInstallError.APPLICATION_NOT_FOUND],
  ["APP_INSTALL_ERR007", ApplicationInstallError.DEVICE_NOT_PROVISIONED],
  ["APP_INSTALL_ERR008", ApplicationInstallError.APPLICATION_METADATA_MISSING],
  ["APP_INSTALL_ERR009", ApplicationInstallError.SIGNING_FAILED],
  ["APP_INSTALL_ERR010", ApplicationInstallError.INSTALLATION_FAILED],
  ["APP_INSTALL_ERR011", ApplicationInstallError.TIMEOUT]
]);

/**
 * Thrown when the server refuses or fails an application installation.
 *
 * It is a {@link DeviceParkHttpError}, so `status` and `body` are available and existing handlers
 * keep catching it.
 */
export class ApplicationInstallException extends DeviceParkHttpError {
  public readonly error: ApplicationInstallErrorType;
  /** Error code sent by the server, or `null` if the response carried none. */
  public readonly code: string | null;

  public constructor(status: number, body: string, options?: ErrorOptions) {
    super(status, body, options);
    const { errorCode, errorMessage } = readErrorBody(body);
    this.code = errorCode;
    this.error = ERRORS_BY_CODE.get(errorCode ?? "") ?? ApplicationInstallError.UNKNOWN;
    if (errorMessage) {
      this.message = errorMessage;
    }
  }
}

function readErrorBody(body: string): { errorCode: string | null; errorMessage: string | null } {
  try {
    const parsed = JSON.parse(body) as { errorCode?: unknown; errorMessage?: unknown } | null;
    return {
      errorCode: typeof parsed?.errorCode === "string" ? parsed.errorCode : null,
      errorMessage: typeof parsed?.errorMessage === "string" ? parsed.errorMessage : null
    };
  } catch {
    // A proxy or gateway answered: there is no error body to read.
    return { errorCode: null, errorMessage: null };
  }
}
