// Websocket endpoint on the existing http server (BUILD-PLAN Phase 3). Push-only: the server tells every connected
// player about each round phase change, and a fresh connection immediately gets the current snapshot, so a reconnect
// (or a late joiner) resumes mid-round with nothing else to ask for (DICE-MAGIC-SPEC §8). Bets are placed over HTTP
// (POST /api/game/play); the socket never decides anything.
//
// Auth: browsers can't set headers on a WebSocket, so the session token rides in the query string
// (`/ws?token=…`). Same bearer token as the HTTP routes; an unknown token is refused at the upgrade with a 401.

import type { Server } from "node:http";

import { WebSocket, WebSocketServer } from "ws";

import { type RoundEvent, roundLoop } from "./roundLoop.ts";
import { getSession, type Session } from "../sessions.ts";

type Loop = Pick<typeof roundLoop, "betFor" | "snapshot" | "subscribe">;

export function attachWs(server: Server, loop: Loop = roundLoop) {
	const wss = new WebSocketServer({ noServer: true });
	const players = new Map<WebSocket, Session>();

	const send = (ws: WebSocket, event: RoundEvent) => {
		if (ws.readyState !== WebSocket.OPEN) return;
		// The keyframes are sent once, when the round starts playing; the result broadcast just updates phase and bets.
		const round = event.kind === "settled" ? { ...event.round, playback: undefined } : event.round;
		ws.send(JSON.stringify({ type: event.kind, round, bet: loop.betFor(players.get(ws)!.playerId) ?? null }));
	};

	server.on("upgrade", (req, socket, head) => {
		const url = new URL(req.url ?? "/", "http://localhost");
		const session = url.pathname === "/ws" ? getSession(url.searchParams.get("token") ?? undefined) : undefined;
		if (!session) {
			socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
			socket.destroy();
			return;
		}
		wss.handleUpgrade(req, socket, head, ws => {
			players.set(ws, session);
			ws.on("close", () => players.delete(ws));
			ws.on("error", () => players.delete(ws));
			send(ws, { kind: "state", round: loop.snapshot() });
		});
	});

	const unsubscribe = loop.subscribe(event => {
		for (const ws of players.keys()) send(ws, event);
	});

	return {
		close() {
			unsubscribe();
			for (const ws of players.keys()) ws.terminate();
			wss.close();
		}
	};
}
