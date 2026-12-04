#!/usr/bin/env bash
set -euo pipefail

workspace=$PWD
test_dir=$(mktemp -d)
cd "$test_dir"
compose=(docker compose -p echoly-cloudflare-check -f compose.yaml -f test.yaml)
trap '"${compose[@]}" down' EXIT
sed -e 's/填写当前教师账号/teacher/' \
  -e 's/填写当前教师密码/test-only-password/' \
  -e 's/填写你的 Cloudflare Token/test-only-token/' \
  "$workspace/compose.cloudflare.yaml" > compose.yaml

mkdir fixtures
for number in first second; do
  openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=study.example.com \
    -addext subjectAltName=DNS:study.example.com \
    -keyout "fixtures/$number.key" -out "fixtures/$number.crt"
done
cat > fixtures/certbot <<'SH'
#!/bin/sh
set -eu
case " $* " in *' --dns-cloudflare '*) ;; *) exit 1;; esac
test "$(stat -c %a /run/echoly-certbot/cloudflare.ini)" = 600
grep -qx 'dns_cloudflare_api_token = test-only-token' /run/echoly-certbot/cloudflare.ini
test -z "${CLOUDFLARE_DNS_API_TOKEN:-}"
revision=$(cat /fixtures/revision)
if [ "$revision" = fail ]; then exit 1; fi
live=/etc/letsencrypt/live/study.example.com
mkdir -p "$live"
cp "/fixtures/$revision.crt" "$live/fullchain.pem"
cp "/fixtures/$revision.key" "$live/privkey.pem"
SH
printf '#!/bin/sh\nexec /bin/sleep 1\n' > fixtures/sleep
chmod 755 fixtures/certbot fixtures/sleep
chmod 644 fixtures/*.crt
cat > test.yaml <<'YAML'
services:
  certbot:
    environment:
      PATH: /fixtures:/opt/certbot/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
    volumes:
      - ./fixtures:/fixtures:ro
YAML

request=(curl --fail --silent --show-error --noproxy '*' --resolve 'study.example.com:6565:127.0.0.1')
origin=https://study.example.com:6565
health() {
  "${request[@]}" --cacert "fixtures/$1.crt" "$origin/healthz"
}
"${compose[@]}" up -d --no-deps --pull never echoly
if health first 2>/dev/null; then exit 1; fi

echo first > fixtures/revision
"${compose[@]}" up -d --pull never certbot
wait_for_certificate() {
  for ((attempt=0; attempt<25; attempt++)); do
    if health "$1" 2>/dev/null; then return 0; fi
    sleep 1
  done
  "${compose[@]}" logs
  return 1
}
wait_for_certificate first
test "$(sudo stat -c '%u:%g:%a' ./echoly-certs/site.pem)" = 1000:1000:400
test "$(sudo stat -c '%a' ./certbot-account)" = 700

"${request[@]}" --cacert fixtures/first.crt -c cookies.txt -D response.txt \
  -H 'Content-Type: application/json' -d '{"username":"teacher","password":"test-only-password"}' \
  "$origin/api/teacher/login"
grep -qi '^set-cookie:.*; Secure' response.txt
"${request[@]}" --cacert fixtures/first.crt -b cookies.txt \
  -H 'Content-Type: application/json' -d '{"name":"Cloudflare TLS test"}' "$origin/api/classes"

started=$(docker inspect -f '{{.State.StartedAt}}' echoly)
echo fail > fixtures/revision.tmp
mv fixtures/revision.tmp fixtures/revision
for ((attempt=0; attempt<10; attempt++)); do
  if "${compose[@]}" logs certbot | grep 'Retrying in one hour.' >/dev/null; then break; fi
  sleep 1
done
"${compose[@]}" logs certbot | grep 'Retrying in one hour.' >/dev/null
health first

echo second > fixtures/revision.tmp
mv fixtures/revision.tmp fixtures/revision
wait_for_certificate second
test "$(docker inspect -f '{{.State.StartedAt}}' echoly)" = "$started"
"${compose[@]}" restart echoly
wait_for_certificate second
sudo grep -q 'Cloudflare TLS test' ./echoly-data/state.json
