// Test helper: the multiplayer play request's `{ message: { start } }` envelope.
export const startBody = (stake: unknown, colour: unknown = "red") => ({ message: { start: { stake, colour } } });
