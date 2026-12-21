import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { DeviceParkApiClient } from "../DeviceParkApiClient.js";
import { Credentials } from "../authentication/credentials/Credentials.js";

test("ApplicationApi sends the image injection preference", async () => {
  const uploadHeaders: Record<string, string>[] = [];
  const fetchImplementation: typeof fetch = async (input, init) => {
    if (String(input).endsWith("/uaa/oauth2/token")) {
      return Response.json({
        access_token: "token",
        token_type: "Bearer",
        expires_in: 3600
      });
    }

    uploadHeaders.push(init?.headers as Record<string, string>);
    return Response.json({ fileKey: "application-key" });
  };

  const client = DeviceParkApiClient.builder()
    .url("https://devicepark.testinium.io")
    .credentials(Credentials.create("client-id", "client-secret"))
    .fetchImplementation(fetchImplementation)
    .build();

  try {
    await client.applications().upload(Readable.from("default"), "app.apk", "1.0.0");
    await client.applications().upload(Readable.from("enabled"), "app.apk", "1.0.0", true);
  } finally {
    await client.close();
  }

  assert.equal(uploadHeaders[0]?.["image-injection"], "false");
  assert.equal(uploadHeaders[1]?.["image-injection"], "true");
});

test("maps the server's size_in_bytes to sizeInBytes", async () => {
  const body = { size: 1, page: 0, totalPages: 1, totalElements: 1, data: [{ fileKey: "k", version: "1", size_in_bytes: 123 }] };
  const fetchImplementation: typeof fetch = async (input) =>
    String(input).endsWith("/uaa/oauth2/token")
      ? Response.json({ access_token: "token", token_type: "Bearer", expires_in: 3600 })
      : Response.json(body);
  const client = DeviceParkApiClient.builder()
    .url("https://devicepark.testinium.io")
    .credentials(Credentials.create("client-id", "client-secret"))
    .fetchImplementation(fetchImplementation)
    .build();

  try {
    const page = await client.applications().list();
    assert.equal(page.data[0]?.sizeInBytes, 123);
    assert.equal("size_in_bytes" in (page.data[0] ?? {}), false);
  } finally {
    await client.close();
  }
});

function tokenOr(handler: (input: string, init?: RequestInit) => Response | Promise<Response>): typeof fetch {
  return async (input, init) =>
    String(input).endsWith("/uaa/oauth2/token")
      ? Response.json({ access_token: "token", token_type: "Bearer", expires_in: 3600 })
      : handler(String(input), init);
}

function buildClient(fetchImplementation: typeof fetch) {
  return DeviceParkApiClient.builder()
    .url("https://devicepark.testinium.io")
    .credentials(Credentials.create("client-id", "client-secret"))
    .fetchImplementation(fetchImplementation)
    .build();
}

test("ApplicationApi downloads an application as a stream", async () => {
  const requests: Array<{ url: URL; method: string; accept: string | undefined }> = [];
  const client = buildClient(
    tokenOr((input, init) => {
      requests.push({
        url: new URL(input),
        method: init?.method ?? "GET",
        accept: (init?.headers as Record<string, string>)?.accept
      });
      return new Response("apk-bytes", { headers: { "content-type": "application/octet-stream" } });
    })
  );

  try {
    const stream = await client.applications().download("key/with space");
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk));
    }
    assert.equal(Buffer.concat(chunks).toString(), "apk-bytes");
  } finally {
    await client.close();
  }

  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.method, "GET");
  assert.equal(requests[0]?.accept, "application/octet-stream");
  assert.equal(requests[0]?.url.pathname, "/storage/api/v1/public/applications/key%2Fwith%20space");
});

test("ApplicationApi download rejects an empty file key and surfaces a failed response", async () => {
  const client = buildClient(tokenOr(() => new Response("not found", { status: 404 })));

  try {
    await assert.rejects(() => client.applications().download(" "), /fileKey cannot be empty/);
    await assert.rejects(
      () => client.applications().download("missing"),
      (error: unknown) => (error as { status?: number }).status === 404
    );
  } finally {
    await client.close();
  }
});
