import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { Credentials } from "../authentication/credentials/Credentials.js";
import { DeviceParkHttpClient } from "../client/DeviceParkHttpClient.js";
import { DeviceParkApiClient } from "../DeviceParkApiClient.js";
import { ApplicationInstallError, ApplicationInstallException } from "../index.js";
import { DeviceParkConfigError, DeviceParkHttpError } from "../sdk/errors/index.js";

const RESULT = {
  serial: "R58M123ABC",
  fileKey: "file-key",
  bundleId: null,
  platform: "android",
  installMethod: "ADB"
};

const tokenResponse = () => Response.json({ access_token: "token", token_type: "Bearer", expires_in: 3600 });

function clientWith(respond: (url: URL, init: RequestInit) => Response): DeviceParkApiClient {
  return DeviceParkApiClient.builder()
    .url("https://devicepark.testinium.io")
    .credentials(Credentials.create("client-id", "client-secret"))
    .fetchImplementation(async (input, init) =>
      String(input).endsWith("/uaa/oauth2/token") ? tokenResponse() : respond(new URL(String(input)), init ?? {})
    )
    .build();
}

/** A real server, so that the built-in transport for long installations is exercised. */
async function withServer(
  handle: (response: ServerResponse) => void,
  run: (url: string, received: { path?: string; headers?: IncomingHttpHeaders; body?: string }) => Promise<void>
): Promise<void> {
  const received: { path?: string; headers?: IncomingHttpHeaders; body?: string } = {};
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      if (request.url === "/uaa/oauth2/token") {
        response.end(JSON.stringify({ access_token: "token", token_type: "Bearer", expires_in: 3600 }));
        return;
      }
      received.path = `${request.method} ${request.url}`;
      received.headers = request.headers;
      received.body = body;
      handle(response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, received);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("ApplicationApi.install posts the file key to the device and returns the result", async () => {
  let call: { url: URL; init: RequestInit } | undefined;
  const client = clientWith((url, init) => {
    call = { url, init };
    return Response.json(RESULT);
  });

  const result = await client.applications().install("serial/1", "file-key");

  assert.deepEqual(result, RESULT);
  assert.equal(call?.init.method, "POST");
  assert.equal(call?.url.pathname, "/management/api/v1/public/devices/serial%2F1/apps");
  assert.deepEqual(JSON.parse(String(call?.init.body)), { fileKey: "file-key" });
});

test("ApplicationApi.install maps every contract error code", async () => {
  const contract: Array<[string, number, string]> = [
    ["APP_INSTALL_ERR001", 404, ApplicationInstallError.DEVICE_NOT_FOUND],
    ["APP_INSTALL_ERR002", 403, ApplicationInstallError.PUBLIC_DEVICE_NOT_SUPPORTED],
    ["APP_INSTALL_ERR003", 409, ApplicationInstallError.DEVICE_OFFLINE],
    ["APP_INSTALL_ERR004", 409, ApplicationInstallError.DEVICE_BUSY],
    ["APP_INSTALL_ERR005", 400, ApplicationInstallError.PLATFORM_MISMATCH],
    ["APP_INSTALL_ERR006", 404, ApplicationInstallError.APPLICATION_NOT_FOUND],
    ["APP_INSTALL_ERR007", 409, ApplicationInstallError.DEVICE_NOT_PROVISIONED],
    ["APP_INSTALL_ERR008", 422, ApplicationInstallError.APPLICATION_METADATA_MISSING],
    ["APP_INSTALL_ERR009", 422, ApplicationInstallError.SIGNING_FAILED],
    ["APP_INSTALL_ERR010", 422, ApplicationInstallError.INSTALLATION_FAILED],
    ["APP_INSTALL_ERR011", 504, ApplicationInstallError.TIMEOUT]
  ];

  for (const [errorCode, status, expected] of contract) {
    const client = clientWith(() => Response.json({ errorCode, errorMessage: `message ${errorCode}` }, { status }));

    await assert.rejects(client.applications().install("serial", "file-key"), (error: unknown) => {
      assert.ok(error instanceof ApplicationInstallException);
      assert.ok(error instanceof DeviceParkHttpError);
      assert.equal(error.error, expected);
      assert.equal(error.code, errorCode);
      assert.equal(error.status, status);
      assert.equal(error.message, `message ${errorCode}`);
      return true;
    });
  }
});

test("ApplicationApi.install reports a response outside the contract as UNKNOWN", async () => {
  const client = clientWith(() => new Response("<html>Gateway Timeout</html>", { status: 504 }));

  await assert.rejects(client.applications().install("serial", "file-key"), (error: unknown) => {
    assert.ok(error instanceof ApplicationInstallException);
    assert.equal(error.error, ApplicationInstallError.UNKNOWN);
    assert.equal(error.code, null);
    assert.equal(error.status, 504);
    return true;
  });
});

test("ApplicationApi.install does not report rejected credentials as a failed installation", async () => {
  const client = DeviceParkApiClient.builder()
    .url("https://devicepark.testinium.io")
    .credentials(Credentials.create("client-id", "wrong"))
    .fetchImplementation(async () => new Response("invalid_client", { status: 401 }))
    .build();

  await assert.rejects(client.applications().install("serial", "file-key"), (error: unknown) => {
    assert.ok(error instanceof DeviceParkHttpError);
    assert.ok(!(error instanceof ApplicationInstallException));
    return true;
  });
});

test("ApplicationApi.install rejects blank arguments without calling the server", async () => {
  const client = clientWith(() => assert.fail("the server must not be called"));

  await assert.rejects(client.applications().install(" ", "file-key"), DeviceParkConfigError);
  await assert.rejects(client.applications().install("serial", ""), DeviceParkConfigError);
});

test("ApplicationApi.install works over the built-in transport", async () => {
  await withServer(
    (response) => response.end(JSON.stringify(RESULT)),
    async (url, received) => {
      const client = DeviceParkApiClient.builder().url(url).credentialsFrom("client-id", "client-secret").build();

      assert.deepEqual(await client.applications().install("R58M123ABC", "file-key"), RESULT);
      assert.equal(received.path, "POST /management/api/v1/public/devices/R58M123ABC/apps");
      assert.equal(received.headers?.authorization, "Bearer token");
      assert.equal(received.headers?.["content-type"], "application/json");
      assert.equal(received.body, JSON.stringify({ fileKey: "file-key" }));
    }
  );
});

test("ApplicationApi.install reads errors over the built-in transport", async () => {
  await withServer(
    (response) => {
      response.statusCode = 409;
      response.end(JSON.stringify({ errorCode: "APP_INSTALL_ERR004", errorMessage: "Device is busy" }));
    },
    async (url) => {
      const client = DeviceParkApiClient.builder().url(url).credentialsFrom("client-id", "client-secret").build();

      await assert.rejects(client.applications().install("serial", "file-key"), (error: unknown) => {
        assert.ok(error instanceof ApplicationInstallException);
        assert.equal(error.error, ApplicationInstallError.DEVICE_BUSY);
        return true;
      });
    }
  );
});

test("a long request is aborted when its own timeout elapses", async () => {
  await withServer(
    () => undefined,
    async (url) => {
      const http = new DeviceParkHttpClient({
        baseUrl: url,
        credentials: Credentials.create("client-id", "client-secret"),
        timeoutMs: 60_000,
        defaultHeaders: {}
      });

      await assert.rejects(http.postAwaiting("/slow", {}, 100), { name: "AbortError" });
    }
  );
});
