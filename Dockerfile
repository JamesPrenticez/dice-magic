# Game server image for Render. server/data (books, gitignored) is generated here at build time,
# so the first build is slow; later ones reuse Docker's layer cache until server/, math/ or the lockfile change.
FROM node:24-trixie-slim

RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv \
	&& rm -rf /var/lib/apt/lists/* \
	&& corepack enable
ENV HUSKY=0 CI=true
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY math ./math
COPY server ./server
# `python3` is what math:setup runs on Linux; math/env is rebuilt here, never copied (.dockerignore).
RUN pnpm math:rounds && pnpm math:setup && pnpm math:books

ENV NODE_ENV=production
CMD ["node", "--disable-warning=ExperimentalWarning", "server/src/index.ts"]
