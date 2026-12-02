// What every backend adapter shares: the error type and the session-expiry hook StoreSync listens on.

let onSessionExpired: (() => void) | null = null;

/** Notified when the server rejects our session. Consumed by StoreSync, so no store imports this layer. */
export function setOnSessionExpired(fn: () => void) {
	onSessionExpired = fn;
}

let muted = false;

export const notifySessionExpired = () => {
	if (!muted) onSessionExpired?.();
};

/**
 * Runs the boot-time session bring-up. A stored session the server no longer knows (a restarted host) is replaced
 * inside it, so the expiry must not reset the phase to "loading": nothing would ever advance it again.
 */
export async function whileBooting<T>(boot: () => Promise<T>): Promise<T> {
	muted = true;
	try {
		return await boot();
	} finally {
		muted = false;
	}
}

export class ApiError extends Error {
	constructor(
		public status: number,
		public code: string,
		message: string
	) {
		super(message);
	}
}

/** Stake's RGS answers `{ error: "ERR_*", message }`; our own routes answer `{ error: { code, message } }`. */
function errorOf(data: unknown): { code?: string; message?: string } {
	const body = data as { error?: unknown; message?: string } | null;
	if (typeof body?.error === "string") return { code: body.error, message: body.message };
	const nested = body?.error as { code?: string; message?: string } | undefined;
	return { code: nested?.code, message: nested?.message };
}

/** fetch + JSON, with network failures and non-2xx answers surfaced as ApiError. Adapters add their own session rules. */
export async function requestJson<T>(url: string, init: RequestInit): Promise<T> {
	let res: Response;
	try {
		res = await fetch(url, init);
	} catch (err) {
		throw new ApiError(0, "network_error", err instanceof Error ? err.message : "Network request failed");
	}
	const data = await res.json().catch(() => null);
	if (!res.ok) {
		const { code, message } = errorOf(data);
		throw new ApiError(res.status, code ?? "unknown", message ?? res.statusText);
	}
	return data as T;
}

export const postInit = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
	method: "POST",
	headers: { "content-type": "application/json", ...headers },
	body: JSON.stringify(body)
});
