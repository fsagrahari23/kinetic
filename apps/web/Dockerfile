# Kinetic web frontend. Build from the repository root (the app uses npm workspaces):
#   docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_BACKEND_URL=https://api.example.org -t kinetic-frontend .
# NEXT_PUBLIC_* values are compiled into the browser bundle, so they are build arguments.
# BACKEND_INTERNAL_URL is read at runtime by the server-side proxy.
FROM node:25-alpine AS build
WORKDIR /repo
ARG NEXT_PUBLIC_BACKEND_URL=http://localhost:8000
ARG NEXT_PUBLIC_RELEASES_URL=
ARG NEXT_PUBLIC_REPO_URL=
ENV NEXT_PUBLIC_BACKEND_URL=$NEXT_PUBLIC_BACKEND_URL \
    NEXT_PUBLIC_RELEASES_URL=$NEXT_PUBLIC_RELEASES_URL \
    NEXT_PUBLIC_REPO_URL=$NEXT_PUBLIC_REPO_URL \
    NEXT_TELEMETRY_DISABLED=1
# Manifests first so the dependency layer is cached.
COPY package.json package-lock.json ./
COPY packages/ui/package.json packages/ui/
COPY packages/api-client/package.json packages/api-client/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @kinetic/web --include-workspace-root=false --ignore-scripts
COPY packages packages
COPY apps/web apps/web
RUN npm run build -w @kinetic/web

FROM node:25-alpine
WORKDIR /repo
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /repo /repo
WORKDIR /repo/apps/web
USER node
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000"]
