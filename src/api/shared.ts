// What every backend adapter shares: the error type and the session-expiry hook StoreSync listens on.

let onSessionExpired: (() => void) | null = null;

/** Notified when the server rejects our session. Consumed by StoreSync, so no store imports this layer. */
export function setOnSessionExpired(fn: () => void) {
	onSessionExpired = fn;
}

export const notifySessionExpired = () => onSessionExpired?.();

export class ApiError extends Error {
	constructor(
		public status: number,
		public code: string,
		message: string
	) {
		super(message);
	}
}
