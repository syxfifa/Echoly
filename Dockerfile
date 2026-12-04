FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 ECHOLY_DATA=/var/lib/echoly/state.json
LABEL org.opencontainers.image.title="Echoly" org.opencontainers.image.version="1.3.0"

COPY VERSION server.mjs state-file.mjs auto-https.mjs *.html *.css *.js *.png *.webmanifest ./
COPY data/grade4-upper.js ./data/grade4-upper.js
COPY design/preview.css ./design/preview.css
COPY scripts/data.mjs scripts/healthcheck.mjs ./scripts/
RUN install -d -o node -g node -m 0750 /var/lib/echoly

USER node
EXPOSE 8080
VOLUME ["/var/lib/echoly"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD ["node", "scripts/healthcheck.mjs"]
CMD ["node", "server.mjs"]
