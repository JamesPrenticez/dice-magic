// Runs the Math SDK game with its own Python venv (math/env), so no global Python setup is needed.
//
//   pnpm math:setup     create math/env and install the SDK's requirements (needs Python 3.12+ on PATH)
//   pnpm math:books     build the books from the generated rounds into server/data/

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const math = fileURLToPath(new URL("../../math/", import.meta.url));
const windows = process.platform === "win32";
const venvPython = join(math, "env", windows ? "Scripts/python.exe" : "bin/python");

function run(command: string, args: string[]) {
	const { status, error } = spawnSync(command, args, { stdio: "inherit" });
	if (error) throw new Error(`Could not run ${command}: ${error.message}`);
	if (status) process.exit(status);
}

const [task, ...rest] = process.argv.slice(2);

if (task === "setup") {
	run(windows ? "python" : "python3", ["-m", "venv", join(math, "env")]);
	// requirements.txt starts with an editable git install of the SDK itself; `math/` already is the SDK.
	const requirements = readFileSync(join(math, "requirements.txt"), "utf8")
		.split("\n")
		.filter(line => !line.startsWith("-e"))
		.join("\n");
	const file = join(mkdtempSync(join(tmpdir(), "math-")), "requirements.txt");
	writeFileSync(file, requirements);
	run(venvPython, ["-m", "pip", "install", "-r", file]);
} else if (task === "books") {
	run(venvPython, [join(math, "games/dice_magic/run.py"), ...rest]);
} else {
	console.error("Usage: run-math.ts setup | books [rounds]");
	process.exit(1);
}
