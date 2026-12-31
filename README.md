# Device Park Public SDK for Node.js

The official Node.js SDK for integrating test automation and CI systems with Device Park.

The SDK provides typed clients for discovering devices, selecting device pools, reserving devices, managing test sessions and storing mobile application artifacts. Its public domain model and lifecycle follow the Device Park Java SDK so teams can use the same concepts across Java and Node.js projects.

## Capabilities

- List devices, retrieve device details and inspect installed applications.
- List, create and delete device pools; identify the default pool and manage device membership.
- Reserve an exact device, a device pool or a device matching platform criteria.
- Optionally remove non-default applications before device allocation.
- Inspect active and queued allocations.
- Start multiple sequential sessions from the same active allocation.
- Stop sessions and collect Appium logs or screen recordings.
- Get a WebSocket URL to watch the device screen of an active session or of a private device.
- Retry a request once with a fresh access token when the API answers `401`.
- Upload, list and delete APK or IPA artifacts.
- Enable image injection for supported application-upload workflows.
- Install an uploaded APK or IPA on a private device without starting a session.
- Authenticate with OAuth2 client credentials and renew access tokens automatically.

## Requirements

- Node.js 18 or newer
- Device Park `clientId` and `clientSecret`
- Access to the required Device Park environment, devices and pools

## Installation

```bash
npm install @device-park/public-sdk
```

The package includes ESM JavaScript and TypeScript declarations.

## Authentication

Store credentials in your CI secret store or environment. Do not commit them to source control.

```bash
export DEVICEPARK_CLIENT_ID=your-client-id
export DEVICEPARK_CLIENT_SECRET=your-client-secret
```

Create one client for the test run and reuse it:

```typescript
import {
  Credentials,
  DeviceParkApiClient
} from "@device-park/public-sdk";

const client = DeviceParkApiClient.builder()
  .url("https://devicepark.testinium.io")
  .credentials(Credentials.fromEnvironment())
  .timeout(60)
  .build();
```

`Credentials.fromEnvironment()` reads `DEVICEPARK_CLIENT_ID` and `DEVICEPARK_CLIENT_SECRET`. Credentials already held by the application can be supplied with `Credentials.create(clientId, clientSecret)`.

The client obtains an access token on the first SDK operation, keeps it in memory and renews it before expiration. Create one client per test run so the cached token can be reused.

## First Device Session

A Device Park test normally follows this lifecycle:

1. List devices or pools.
2. Create an allocation to reserve a device.
3. Start a session with the returned `allocationId`.
4. Run the Appium test.
5. Stop the session.
6. Release the allocation after the final session.
7. Close the SDK client.

```typescript
import {
  Credentials,
  DeviceAllocationRequestBuilder,
  DeviceParkApiClient,
  DeviceStartSessionRequestBuilder,
  ListDevicesRequestBuilder
} from "@device-park/public-sdk";

const client = DeviceParkApiClient.builder()
  .url("https://devicepark.testinium.io")
  .credentials(Credentials.fromEnvironment())
  .build();

let allocationId: string | undefined;
let sessionId: string | undefined;

try {
  const devices = await client.devices().list(
    new ListDevicesRequestBuilder().page(0).size(20).build()
  );

  const selectedDevice = devices.data[0];
  if (!selectedDevice?.serial) {
    throw new Error("No Device Park device is available");
  }

  const allocation = await client.allocations().create(
    new DeviceAllocationRequestBuilder()
      .serial(selectedDevice.serial)
      .priority(3)
      .build()
  );

  allocationId = allocation.allocationId ?? undefined;
  if (!allocationId) {
    throw new Error("Allocation id is missing");
  }

  if (!allocation.deviceSerial) {
    throw new Error(
      `Allocation ${allocationId} is waiting for a device`
    );
  }

  const session = await client.sessions().start(
    new DeviceStartSessionRequestBuilder()
      .allocationId(allocationId)
      .userId(42)
      .userEmail("qa@example.com")
      .companyId(7)
      .companyName("Example Company")
      .videoRecording(true)
      .build()
  );

  sessionId = session.sessionId ?? undefined;
  if (!sessionId) {
    throw new Error("Session id is missing");
  }

  console.log(`Session started: ${sessionId}`);
  // Run Appium automation for the active session.
} finally {
  if (sessionId) {
    await client.sessions().stop(sessionId);
  }

  if (allocationId) {
    await client.allocations().delete(allocationId);
  }

  await client.close();
}
```

## Allocation and Session Lifecycle

An allocation is a temporary device reservation. Store its `allocationId` immediately after creation.

If `deviceSerial` is not assigned, the allocation can be waiting in the queue. Inspect the same allocation until a device is assigned or the test-runner deadline is reached. Do not create duplicate allocations while waiting.

One active allocation can be reused for multiple sessions:

```typescript
const firstSession = await client.sessions().start(
  new DeviceStartSessionRequestBuilder()
    .allocationId(allocationId)
    .userId(42)
    .userEmail("qa@example.com")
    .companyId(7)
    .companyName("Example Company")
    .build()
);

await client.sessions().stop(firstSession.sessionId!);

const secondSession = await client.sessions().start(
  new DeviceStartSessionRequestBuilder()
    .allocationId(allocationId)
    .userId(42)
    .userEmail("qa@example.com")
    .companyId(7)
    .companyName("Example Company")
    .build()
);
```

Stop the current session before starting the next unless concurrent sessions are enabled for the Device Park environment. Release the allocation only after the final session.

## SDK Services

| Service | Purpose | Main methods |
|---|---|---|
| `client.devices()` | Discover devices and installed applications | `list`, `listByDefaultPool`, `get`, `apps`, `streamTicketUrl` |
| `client.pools()` | Discover and manage device pools | `list`, `listByDefaultPool`, `create`, `delete`, `settings`, `setReservationEnabled`, `addDevices`, `removeDevices` |
| `client.allocations()` | Allocate and release devices | `create`, `list`, `delete` |
| `client.reservations()` | Reserve a device for a future time window | `create`, `list`, `listBySerial`, `listByCode`, `cancel` |
| `client.sessions()` | Manage test sessions and artifacts | `start`, `list`, `streamUrl`, `streamTicketUrl`, `stop`, `logs`, `screenRecords` |
| `client.applications()` | Manage and install APK and IPA artifacts | `upload`, `list`, `download`, `install`, `delete` |

List methods return `PageDto<T>` with `page`, `size`, `totalPages`, `totalElements` and `data`.

List default applications installed on a device:

```typescript
import {
  DeviceAppFilter,
  type DeviceAppFilterRequest,
  ListDeviceAppsRequestBuilder,
  SearchOperation
} from "@device-park/public-sdk";

const filterRequest: DeviceAppFilterRequest = {
  key: DeviceAppFilter.IS_DEFAULT,
  value: true,
  operation: SearchOperation.EQUAL
};

const apps = await client.devices().apps(
  "00008140-000C58300CBB801C",
  new ListDeviceAppsRequestBuilder().filters([filterRequest]).build()
);
```

Get a one-time WebSocket URL for watching the screen of a private device assigned to your client:

```typescript
const streamUrl = await client.devices().streamTicketUrl("R58M123ABC");
```

The URL carries a single-use ticket instead of an access token. Request a new one for every connection and do not log it. A public device is rejected with `409`, and a device that is not assigned to your client with `404`.

List the default pool while retaining pagination and sorting options:

```typescript
import { ListPoolsRequestBuilder } from "@device-park/public-sdk";

const defaultPools = await client.pools().listByDefaultPool(
  new ListPoolsRequestBuilder().page(0).size(20).build()
);

console.log(defaultPools.data[0]?.isDefault);
```

Create a pool and manage its devices by serial number:

```typescript
import { CreatePoolRequestBuilder } from "@device-park/public-sdk";

const pool = await client.pools().create(
  new CreatePoolRequestBuilder().name("Android Regression").build()
);

await client.pools().addDevices(pool.id!, ["SERIAL-1", "SERIAL-2"]);
await client.pools().removeDevices(pool.id!, ["SERIAL-1"]);
await client.pools().delete(pool.id!);
```

Allocation requests keep installed applications by default. Remove only non-default applications when the workflow requires a clean device:

```typescript
import {
  DeviceAllocationRequestBuilder,
  RemoveAppSelection
} from "@device-park/public-sdk";

const request = new DeviceAllocationRequestBuilder()
  .devicePoolId("android-regression")
  .removeApps(RemoveAppSelection.REMOVE_WITHOUT_IS_DEFAULT_APPS)
  .build();
```


## Pool Settings

Reservation is enabled or disabled per pool. A pool must have reservation enabled before a device in it can be reserved:

```typescript
const settings = await client.pools().settings("your-pool-id");
console.log(settings.reservationEnabled);

const updated = await client.pools().setReservationEnabled("your-pool-id", true);
console.log(updated.reservationEnabled);
```

`pools().list()` also returns `reservationEnabled` on each pool. Other settings on the pool are left unchanged by `setReservationEnabled`.

## Reservations

A reservation holds a device for your client during a future time window. It belongs to the API client, not to an end user: if one client serves several users, keep the owner of each `reservationCode` in your own application.

```typescript
import {
  DeviceAllocationRequestBuilder,
  DeviceReservationRequestBuilder,
  ReservationFilter,
  ReservationSearchRequestBuilder,
  ReservationStatus,
  SearchOperation
} from "@device-park/public-sdk";

const startsAt = new Date(Date.now() + 60 * 60 * 1000);

const reservation = await client.reservations().create(
  new DeviceReservationRequestBuilder()
    .deviceSerial("R58M123ABC")
    .devicePoolId("your-pool-id") // required: a pool with reservation enabled
    .startsAt(startsAt)
    .endsAt(new Date(startsAt.getTime() + 60 * 60 * 1000))
    .build()
);

// Scheduled reservations of the device that have not ended yet
const scheduled = await client.reservations().list(
  new ReservationSearchRequestBuilder()
    .addFilter(ReservationFilter.SERIAL, "R58M123ABC", SearchOperation.EQUAL)
    .addFilter(ReservationFilter.STATUS, ReservationStatus.SCHEDULED, SearchOperation.EQUAL)
    .addFilter(ReservationFilter.ENDS_AT, new Date(), SearchOperation.GREATER_THAN)
    .build()
);

// Once the window has started, allocate with the code
await client.allocations().create(
  new DeviceAllocationRequestBuilder()
    .serial("R58M123ABC")
    .reservationCode(reservation.reservationCode)
    .build()
);

// A reservation that is still SCHEDULED and no longer needed can be cancelled
await client.reservations().cancel(reservation.reservationCode);
```

The server rejects a reservation when:

- `startsAt` is in the past or not before `endsAt`, or `endsAt` is more than 10 days ahead
- the duration exceeds the pool's max allocation duration
- the pool is not your client's, does not contain the device or has reservation disabled
- the device is neither healthy nor busy
- the window overlaps another scheduled reservation of the device
- the device is busy and `startsAt` is earlier than the end of its current allocation

While a reservation is active the device can only be allocated with its code. Other allocations on the device end at least 5 minutes before the next reservation starts, and none is accepted when it starts within 5 minutes.

## Upload an Application

Upload an APK or IPA with a readable Node.js stream:

```typescript
import { createReadStream } from "node:fs";

const application = await client.applications().upload(
  createReadStream("/path/to/mobile-app.apk"),
  "mobile-app.apk",
  "1.0.0"
);

console.log(application.fileKey);
```

Image injection is disabled by default. Enable it only when the test workflow requires Device Park gadget injection:

```typescript
const application = await client.applications().upload(
  createReadStream("/path/to/mobile-app.apk"),
  "mobile-app.apk",
  "1.0.0",
  true
);
```

Use `fileKey` as the stable application identifier. A returned `downloadUrl` can be temporary.

## Download an Application

Download an application you uploaded as a stream. Only an application owned by your client can be downloaded, and the caller must consume or destroy the returned stream:

```typescript
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";

await pipeline(
  await client.applications().download(application.fileKey!),
  createWriteStream("/path/to/mobile-app.apk")
);
```

## Install an Application on a Device

Install an uploaded APK or IPA on one of your **private** devices without starting a session:

```typescript
import {
  ApplicationInstallError,
  ApplicationInstallException
} from "@device-park/public-sdk";

try {
  const result = await client.applications().install("R58M123ABC", application.fileKey!);
  console.log(`Installed with ${result.installMethod}`);
} catch (error) {
  if (!(error instanceof ApplicationInstallException)) {
    throw error;
  }
  if (error.error === ApplicationInstallError.DEVICE_BUSY) {
    console.error("The device is in use, try again later");
  } else {
    console.error(error.status, error.code, error.message);
  }
}
```

The server chooses the method: `ADB` for Android, `MDM` for an iOS device with an MDM assignment and `ZSIGN` for other iOS devices. `result.bundleId` is `null` for Android.

The call resolves when the installation has finished, which can take several minutes. It waits up to 15 minutes regardless of the client's configured timeout, and giving up does not cancel the installation on the server. A proxy or gateway between your runner and Device Park must allow a request that long. Install on several devices by calling it once per device.

This call uses `node:http`, because Node's built-in `fetch` stops waiting for a response after 5 minutes. A `fetchImplementation` set on the builder is used instead, and must tolerate the same wait.

| `error.error` | `error.code` | HTTP | Cause |
|---|---|---|---|
| `DEVICE_NOT_FOUND` | `APP_INSTALL_ERR001` | 404 | The device does not exist, is not assigned to your client or is disabled |
| `PUBLIC_DEVICE_NOT_SUPPORTED` | `APP_INSTALL_ERR002` | 403 | The device is public |
| `DEVICE_OFFLINE` | `APP_INSTALL_ERR003` | 409 | The device is offline or not ready |
| `DEVICE_BUSY` | `APP_INSTALL_ERR004` | 409 | The device is allocated, running, reserved or already installing |
| `PLATFORM_MISMATCH` | `APP_INSTALL_ERR005` | 400 | APK on an iOS device or IPA on an Android device |
| `APPLICATION_NOT_FOUND` | `APP_INSTALL_ERR006` | 404 | The `fileKey` does not exist or belongs to another client |
| `DEVICE_NOT_PROVISIONED` | `APP_INSTALL_ERR007` | 409 | The iOS device has no certificate, which this installation needs |
| `APPLICATION_METADATA_MISSING` | `APP_INSTALL_ERR008` | 422 | The IPA lacks information required for an MDM install |
| `SIGNING_FAILED` | `APP_INSTALL_ERR009` | 422 | The application could not be signed |
| `INSTALLATION_FAILED` | `APP_INSTALL_ERR010` | 422 | The device, hub or MDM server rejected the installation |
| `TIMEOUT` | `APP_INSTALL_ERR011` | 504 | The installation timed out |

Any other response, for example from a proxy, has `error.error` equal to `UNKNOWN`. `ApplicationInstallException` is a `DeviceParkHttpError`.

## Error Handling

```typescript
import {
  DeviceParkConfigError,
  DeviceParkHttpError,
  DeviceParkSerializationError
} from "@device-park/public-sdk";

try {
  const devices = await client.devices().list();
  console.log(devices.data);
} catch (error) {
  if (error instanceof DeviceParkConfigError) {
    console.error("Invalid SDK configuration:", error.message);
  } else if (error instanceof DeviceParkHttpError) {
    console.error("Device Park request failed:", error.status, error.body);
  } else if (error instanceof DeviceParkSerializationError) {
    console.error("Unexpected response format:", error.message);
  } else if (error instanceof Error && error.name === "AbortError") {
    console.error("Device Park request timed out");
  } else {
    throw error;
  }
}
```

Never log client secrets, access tokens or authorization headers.

## Cleanup

Production test runners should perform cleanup from a `finally` block:

1. Stop active sessions.
2. Release allocations after their final session.
3. Close the SDK client.

Handle cleanup failures separately so they do not replace the original test failure.

## Documentation and Support

- [Device Park SDK documentation](https://github.com/device-park/device-park-api-docs)
- [Source repository](https://github.com/device-park/device-park-public-sdk-node)
- [Issue tracker](https://github.com/device-park/device-park-public-sdk-node/issues)

When reporting a problem, include the SDK version and relevant resource identifiers. Remove credentials, tokens and sensitive application data from logs.

## License

Licensed under the [MIT License](LICENSE).
