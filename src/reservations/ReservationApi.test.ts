import assert from "node:assert/strict";
import test from "node:test";
import {
  DeviceAllocationRequestBuilder,
  DeviceParkApiClient,
  DeviceParkConfigError,
  DeviceReservationRequestBuilder,
  ReservationFilter,
  ReservationSearchRequestBuilder,
  SearchOperation
} from "../index.js";

const PATH = "/allocation/api/v1/public/reservations";

interface Call {
  method: string;
  url: URL;
  body: string | undefined;
}

function clientRecording(calls: Call[], responseBody: unknown): DeviceParkApiClient {
  const fetchImplementation = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/uaa/oauth2/token") {
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600, token_type: "Bearer" }));
    }
    calls.push({ method: init?.method ?? "GET", url, body: init?.body as string | undefined });
    return new Response(JSON.stringify(responseBody));
  }) as typeof fetch;

  return DeviceParkApiClient.builder()
    .url("https://dp.example")
    .credentialsFrom("id", "secret")
    .fetchImplementation(fetchImplementation)
    .build();
}

test("reservations.create posts the pool and the window as UTC", async () => {
  const calls: Call[] = [];
  const client = clientRecording(calls, { reservationCode: "code-1", status: "SCHEDULED" });

  const reservation = await client.reservations().create(
    new DeviceReservationRequestBuilder()
      .deviceSerial("R58M123ABC")
      .devicePoolId("pool-1")
      .startsAt(new Date("2026-12-03T13:00:00+03:00"))
      .endsAt("2026-12-03T11:00:00Z")
      .build()
  );

  assert.equal(reservation.reservationCode, "code-1");
  assert.equal(calls[0]?.method, "POST");
  assert.equal(calls[0]?.url.pathname, PATH);
  assert.deepEqual(JSON.parse(calls[0]?.body ?? ""), {
    deviceSerial: "R58M123ABC",
    devicePoolId: "pool-1",
    startsAt: "2026-12-03T10:00:00.000Z",
    endsAt: "2026-12-03T11:00:00Z"
  });
});

test("reservations.list sends sorting and filters, with a Date as an unquoted ISO value", async () => {
  const calls: Call[] = [];
  const client = clientRecording(calls, { data: [], page: 0, size: 50, totalPages: 0, totalElements: 0 });

  await client.reservations().list(
    new ReservationSearchRequestBuilder()
      .size(50)
      .addFilter(ReservationFilter.ENDS_AT, new Date("2026-12-03T10:00:00Z"), SearchOperation.GREATER_THAN)
      .build()
  );

  assert.equal(calls[0]?.url.searchParams.get("sorting.size"), "50");
  assert.equal(calls[0]?.url.searchParams.get("sorting.sortBy"), "ID");
  assert.equal(calls[0]?.url.searchParams.get("filters[0].key"), "ENDS_AT");
  assert.equal(calls[0]?.url.searchParams.get("filters[0].value"), "2026-12-03T10:00:00.000Z");
  assert.equal(calls[0]?.url.searchParams.get("filters[0].operation"), "GREATER_THAN");
});

test("reservations shortcuts filter by serial and by code, and cancel deletes by code", async () => {
  const calls: Call[] = [];
  const client = clientRecording(calls, {});

  await client.reservations().listBySerial("R58M123ABC");
  await client.reservations().listByCode("code-1");
  await client.reservations().cancel("code 1");

  assert.equal(calls[0]?.url.searchParams.get("filters[0].key"), "SERIAL");
  assert.equal(calls[1]?.url.searchParams.get("filters[0].key"), "RESERVATION_CODE");
  assert.equal(calls[2]?.method, "DELETE");
  assert.equal(calls[2]?.url.pathname, `${PATH}/code%201`);
});

test("reservations reject incomplete input without calling the server", async () => {
  const calls: Call[] = [];
  const client = clientRecording(calls, {});

  assert.throws(() => new DeviceReservationRequestBuilder().deviceSerial(" ").build(), DeviceParkConfigError);
  assert.throws(
    () => new DeviceReservationRequestBuilder().deviceSerial("A").startsAt(new Date()).endsAt(new Date()).build(),
    /devicePoolId/
  );
  assert.throws(
    () => new DeviceReservationRequestBuilder().deviceSerial("A").devicePoolId("p").build(),
    DeviceParkConfigError
  );
  await assert.rejects(client.reservations().cancel(" "), DeviceParkConfigError);
  await assert.rejects(client.reservations().listByCode(""), DeviceParkConfigError);
  assert.equal(calls.length, 0);
});

test("allocation request carries the reservation code only when set", () => {
  const request = new DeviceAllocationRequestBuilder().serial("A").reservationCode("code-1").build();

  assert.equal(request.reservationCode, "code-1");
  assert.equal("reservationCode" in new DeviceAllocationRequestBuilder().build(), false);
});
