import { Buffer } from "node:buffer";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

/**
 * A minimal `fetch` for requests whose response takes minutes to start.
 *
 * Node's built-in fetch gives up when the response headers take longer than 5 minutes, whatever the
 * abort signal allows. `node:http` has no such limit, so only the signal ends the wait.
 * Redirects are not followed.
 */
export const awaitingFetch = ((url: string, init: RequestInit): Promise<Response> =>
  new Promise((resolve, reject) => {
    const target = new URL(url);
    const body = String(init.body ?? "");
    const request = target.protocol === "https:" ? httpsRequest : httpRequest;

    const outgoing = request(
      target,
      {
        method: init.method,
        headers: {
          ...(init.headers as Record<string, string>),
          "content-length": String(Buffer.byteLength(body))
        },
        signal: init.signal ?? undefined
      },
      (incoming) => {
        const chunks: Buffer[] = [];
        incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
        incoming.on("error", reject);
        incoming.on("end", () => {
          resolve(new Response(Buffer.concat(chunks).toString("utf8"), { status: incoming.statusCode ?? 502 }));
        });
      }
    );

    // Keeps NAT gateways and load balancers from dropping the silent connection.
    outgoing.on("socket", (socket) => socket.setKeepAlive(true, 60_000));
    outgoing.on("error", reject);
    outgoing.end(body);
  })) as typeof fetch;
