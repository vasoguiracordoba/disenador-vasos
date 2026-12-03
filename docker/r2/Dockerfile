FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install --global wrangler@4.169.1
WORKDIR /app
COPY wrangler.jsonc worker.mjs ./
ENV WRANGLER_SEND_METRICS=false
CMD ["wrangler", "dev", "--local", "--ip", "0.0.0.0", "--port", "8787", "--persist-to", "/data"]
