#!/bin/sh
set -eu
umask 077

domain=${ECHOLY_ACME_DOMAIN:?Set ECHOLY_ACME_DOMAIN}
email=${ECHOLY_ACME_EMAIL:?Set ECHOLY_ACME_EMAIL}
case "${CLOUDFLARE_DNS_API_TOKEN:-}" in
  ''|*[!a-zA-Z0-9_-]*) printf '%s\n' 'Set CLOUDFLARE_DNS_API_TOKEN to a Cloudflare API token.' >&2; exit 1 ;;
esac
if [ "${#domain}" -gt 253 ] || ! printf '%s\n' "$domain" | grep -Eq '^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$'; then
  printf '%s\n' 'Set ECHOLY_ACME_DOMAIN to a DNS hostname without a scheme or port.' >&2
  exit 1
fi

credentials=/run/echoly-certbot/cloudflare.ini
directory=/run/echoly-certs
live=/etc/letsencrypt/live/$domain
mkdir -p /run/echoly-certbot "$directory" /etc/letsencrypt
chmod 0700 /run/echoly-certbot /etc/letsencrypt
chown 0:1000 "$directory"
chmod 0750 "$directory"
printf 'dns_cloudflare_api_token = %s\n' "$CLOUDFLARE_DNS_API_TOKEN" > "$credentials"
unset CLOUDFLARE_DNS_API_TOKEN

publish() {
  pending=$(mktemp "$directory/.site.pem.XXXXXX") || return 1
  if cat "$live/fullchain.pem" "$live/privkey.pem" > "$pending" &&
      chown 1000:1000 "$pending" && chmod 0400 "$pending" &&
      mv -f "$pending" "$directory/site.pem"; then
    return 0
  fi
  rm -f "$pending"
  return 1
}

# Restore the app's bundle if its mount was lost but Certbot's state is intact.
if [ -s "$live/fullchain.pem" ] && [ -s "$live/privkey.pem" ]; then
  publish || printf '%s\n' 'Could not restore the saved certificate bundle.' >&2
fi

child=
trap 'if [ -n "$child" ]; then kill "$child" 2>/dev/null || true; fi; exit 0' TERM INT
while :; do
  printf '%s\n' "[Echoly 证书] 正在检查 $domain 的证书。首次签发会等待 Cloudflare DNS-01 验证。"
  certbot certonly --dns-cloudflare --dns-cloudflare-credentials "$credentials" \
    --dns-cloudflare-propagation-seconds 60 --non-interactive --agree-tos \
    --email "$email" --keep-until-expiring --cert-name "$domain" -d "$domain" &
  child=$!
  if wait "$child" && publish; then
    printf '%s\n' 'Certificate bundle ready. Checking for renewal again in 12 hours.'
    printf '%s\n' "[Echoly 证书] 如果公网打不开，请检查 $domain 的 A/AAAA 记录、仅 DNS 设置，以及公网端口到宿主机的转发。"
    delay=43200
  else
    printf '%s\n' 'Certificate issuance or publishing failed. Retrying in one hour.' >&2
    printf '%s\n' '[Echoly 证书] 请根据上方错误检查 Cloudflare Token、域名区域权限或证书挂载目录。' >&2
    delay=3600
  fi
  sleep "$delay" &
  child=$!
  wait "$child"
done
