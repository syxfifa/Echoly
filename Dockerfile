FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 ECHOLY_DATA=/var/lib/echoly/state.json
LABEL org.opencontainers.image.title="Echoly" org.opencontainers.image.version="1.11.0"

COPY VERSION server.mjs state-file.mjs auto-https.mjs *.html *.css *.js *.png *.webmanifest ./
COPY data/grade4-upper.js data/phonics.js data/pronunciation-timing.js data/pronunciation.json data/pronunciation.pack ./data/
COPY design/preview.css ./design/preview.css
COPY scripts/data.mjs scripts/healthcheck.mjs ./scripts/
COPY scripts/prepare-data.mjs ./scripts/
COPY --chmod=755 scripts/container-entrypoint.sh ./scripts/
RUN command -v setpriv && install -d -o node -g node -m 0750 /var/lib/echoly

EXPOSE 8080
VOLUME ["/var/lib/echoly"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD ["/app/scripts/container-entrypoint.sh", "node", "scripts/healthcheck.mjs"]
ENTRYPOINT ["/app/scripts/container-entrypoint.sh"]
CMD ["node", "server.mjs"]
