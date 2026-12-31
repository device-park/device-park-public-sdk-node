/**
 * How the server installed an application outside a session:
 * `MDM` (iOS with an MDM assignment), `ZSIGN` (iOS without MDM) or `ADB` (Android).
 */
export type ApplicationInstallMethod = "MDM" | "ZSIGN" | "ADB";

/** A successful installation of an application on a device without a session. */
export interface ApplicationInstallResult {
  serial: string;
  fileKey: string;
  /** Bundle identifier of an iOS application; `null` for Android. */
  bundleId: string | null;
  platform: string;
  installMethod: ApplicationInstallMethod;
}
