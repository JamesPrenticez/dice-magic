// Shared plumbing for the HTTP-level tests (node --test, no framework).
// Binds a real port because POST /api/session self-fetches config.port for the
// operator launch (routes/session.ts). Each test file passes its own port so
// files can run concurrently, and none can run beside `pnpm dev:server`
// unless SERVER_PORT moves the dev server.

import { createServer, type Server } from "node:http";
import { after, before } from "node:test";

import { config } from "./config.ts";
import { handle } from "./http.ts";

export interface Call {
	status: number;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	json: any;
}

export function startTestServer(port: number) {
	// Imports hoist, so this runs before any handler reads config.port at request time.
	config.port = port;
	const base = `http://127.0.0.1:${port}`;
	let server: Server;

	before(
		() =>
			new Promise<void>(resolve => {
				server = createServer(handle);
				server.listen(port, resolve);
			})
	);
	after(() => new Promise<void>(resolve => server.close(() => resolve())));

	async function call(method: string, path: string, opts: { token?: string; body?: unknown } = {}): Promise<Call> {
		const headers: Record<string, string> = {};
		if (opts.token) headers.authorization = `Bearer ${opts.token}`;
		if (opts.body !== undefined) headers["content-type"] = "application/json";
		const res = await fetch(`${base}${path}`, {
			method,
			headers,
			body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
		});
		return { status: res.status, json: await res.json() };
	}

	async function newSession() {
		const { json } = await call("POST", "/api/session");
		return json as { sessionToken: string; playerId: string; currency: string; balance: string };
	}

	return { base, call, newSession };
}

export const startBody = (stake: unknown) => ({ message: { start: { stake } } });
export const completeBody = (roundId: string) => ({ message: { complete: { roundId } } });
