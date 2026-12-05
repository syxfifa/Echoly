# Echoly

Echoly 提供四年级英语上册跟读、练习和班级进度统计。

## Docker Compose 部署

### 无域名端口直映

把 `compose.direct.yaml` 下载到部署目录并保存为 `compose.yaml`。将 `ECHOLY_TEACHERS` 的示例密码换成自己的密码。这份配置使用公开的 `latest` 镜像，账号写在 Compose 中，填写真实密码后的文件只保存在部署机上。

首次部署时可以直接启动。镜像会检查数据目录的权限，必要时修复目录本身及现有 `state.json`，随后以 UID/GID `1000` 运行 Echoly。

```sh
docker compose pull
docker compose up -d
```

从 `http://服务器IP:8080/healthz` 检查状态，再打开同一地址下的 `/teacher.html`。需要公网访问时，由部署者将选定的公网 TCP 端口转发到宿主机 `8080`，并从这个对外地址登录后复制班级邀请链接。普通 HTTP 支持选择已有音频，网页直接录音需要浏览器信任的 HTTPS。

此模板将数据保存到 `compose.yaml` 旁的 `echoly-data` 目录。若已有命名卷部署，切换前请备份并恢复旧数据，或保留原卷挂载。后续仍在同一目录执行 `docker compose pull && docker compose up -d` 更新。

如果宿主机的 UID 映射、NAS ACL 或文件系统限制容器调整权限，先在宿主机为容器运行身份配置该目录的读写权限。自定义 Compose `user` 会保留指定身份。已由宿主机管理权限的部署可以设 `ECHOLY_INIT_DATA_PERMISSIONS: "false"` 关闭启动修复。

### Cloudflare 域名和 6565 直映

[下载 Compose 模板](https://raw.githubusercontent.com/syxfifa/Echoly/main/compose.cloudflare.yaml)，在原部署目录保存为 `docker-compose.yml` 或替换正在使用的 `compose.yaml`。只保留一个生效的 Compose 文件。按注释填写教师账号密码、域名、证书邮箱和 Cloudflare API Token。Token 只授权对应区域的 DNS 编辑权限，域名记录使用「仅 DNS（灰云）」。填写后的 YAML 包含明文凭据，仅保存在部署机上。

如果从 HTTP 地址切换，先让学生同步进度并保存续学码。将公网 TCP `6565` 转发到宿主机 TCP `6565`。原先转发到宿主机 `8080` 的规则需要更新。

```sh
docker compose pull
docker compose up -d
docker compose logs -f certbot
```

首次签发完成后，打开 `https://你的域名:6565/healthz` 检查状态，再从同一地址下的 `/teacher.html` 登录并发出新的班级链接。证书服务自动完成 DNS 验证并检查续期，Echoly 自动加载新证书。应用、证书及 ACME 账户分别保存在 `./echoly-data`、`./echoly-certs`、`./certbot-account`。模板无需 `.env`、反向代理或公开端口 `80`、`443`。

如果首次签发失败，从证书服务日志检查域名、邮箱和 Token 权限。修正 YAML 后重新执行 `docker compose up -d`。证书服务会自动重试。

如果日志显示证书已就绪，服务仍打不开，可依次查看：

| 看到的现象 | 检查位置 |
| --- | --- |
| 日志提示等待 DNS-01 验证 | 等待验证。如果失败，查看证书服务输出并核对 Cloudflare Token 的区域权限。 |
| 浏览器说找不到域名 | 添加或修正该域名的 A/AAAA 记录，保持「仅 DNS」。DNS-01 签发本身不会创建访问地址。 |
| 域名能解析但连接超时 | 用 `docker compose ps` 核对端口映射，再检查公网 TCP `6565` 转发到宿主机 `6565` 和宿主机防火墙。 |
| 应用反复报告「Echoly 数据目录」 | 检查挂载目录与容器 UID/GID `1000` 的宿主机权限映射。 |

### 用域名自动启用 HTTPS 和录音

将域名解析到部署服务器，确认公网 TCP `80` 和 `443` 都能直达 Docker 宿主机。若域名有 AAAA 记录，IPv6 也须可达。这份配置由 Echoly 直接提供 HTTPS，用 Certbot 自动签发、续期并加载 Let's Encrypt 证书。

把 `compose.auto-https.yaml` 下载到部署目录并保存为 `compose.yaml`。在同一目录创建 `.env`，填入实际域名、邮箱和教师账号。教师账号和密码仅保存在部署机上。

```dotenv
ECHOLY_DOMAIN=study.example.com
ECHOLY_ACME_EMAIL=admin@example.com
ECHOLY_TEACHERS='{"teacher":"ReplaceWithYourOwnLongPassword"}'
```

```sh
docker compose up -d
docker compose logs -f certbot
```

首次签发期间，普通页面会显示正在准备证书。签发成功后，域名下的 HTTP 教师页、学生页和旧班级链接会自动跳转到 HTTPS，并保留路径及查询参数。学生首次使用网页录音时，在浏览器中允许使用麦克风即可。若签发失败，检查域名解析和公网 `80` 端口，Certbot 会自动重试。

默认使用 `ghcr.io/syxfifa/echoly:latest`，更新时执行 `docker compose pull && docker compose up -d`。如已用原来的 Compose 部署，先停旧服务，并沿用相同的 `echoly` 项目名和 `echoly-data` 命名卷。证书及续期状态也保存在各自的命名卷中。

### 使用 GitHub 构建的镜像

GitHub 仓库收到 `v<版本号>` 标签后，Actions 会核对根目录 `VERSION`、运行自测并启动容器检查 `/healthz`，通过后发布 `ghcr.io/<所有者>/<仓库名>:<版本号>`，支持 Linux `amd64` 和 `arm64`。镜像名称使用小写。发布使用 Actions 自带的 `GITHUB_TOKEN`。首次发布后，可在 GitHub 的包设置中将包设为公开。私有包需要有该包读取权限的 GitHub 账号和含 `read:packages` 的经典令牌，部署前在服务器执行 `docker login ghcr.io`。

需要重新构建已有版本时，在 GitHub Actions 打开 **Publish image to GHCR**，选择 **Run workflow**，填写已推送的版本标签。

在服务器的部署目录放置 `compose.image.yaml` 和 `teachers.local.json`。教师文件格式见下方。按需添加 `compose.tls.yaml` 和 `tls/` 证书目录。在同一目录创建 `.env`，将下例的所有者、仓库名和版本替换为实际值。

```dotenv
ECHOLY_IMAGE=ghcr.io/your-owner/echoly:1.5.0
```

```sh
docker compose -f compose.image.yaml pull
docker compose -f compose.image.yaml up -d --no-build
```

公网直连 HTTPS 时，两条命令的 `-f compose.image.yaml` 后都加上 `-f compose.tls.yaml`，并按下方说明配置地址、端口和证书。更新时先备份，再修改 `.env` 中的镜像版本并重复上述两条命令。已有 Compose 部署在同一 Docker 主机使用相同项目名 `echoly` 和相同的 `echoly-data` 卷时，可直接继续使用原数据。镜像部署的备份与恢复命令也需带上相同的 `-f` 参数。

### 使用源码构建

需要 Docker Engine 和 Compose v2，使用 Linux 容器。先在项目目录创建 `teachers.local.json`，内容是账号到密码的 JSON 对象。替换示例密码后再启动。

```json
{
  "teacher": "替换为你自己的长密码"
}
```

```sh
docker compose up -d --build
docker compose ps
```

默认监听宿主机的 `127.0.0.1:8080`。打开 `http://localhost:8080`，进入「教师端」建班，再复制学生加入链接。班级、个人档案和学习记录写入 Compose 持久卷 `echoly-data`。在 Linux 宿主机上，请确保容器的 `node` 用户（UID 1000）能读取教师账号文件。

### 选择对外入口

可在项目的 `.env` 中设置以下变量，改完后重新运行 `docker compose up -d`。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `ECHOLY_BIND_ADDRESS` | `127.0.0.1` | 宿主机绑定地址。需要其他设备直连时设为 `0.0.0.0`。 |
| `ECHOLY_PUBLIC_PORT` | `8080` | 宿主机映射端口。容器内仍监听 `8080`。 |
| `ECHOLY_TEACHERS_PATH` | `./teachers.local.json` | 教师账号文件路径。 |
| `ECHOLY_SECURE_COOKIES` | `false` | 使用已有 HTTPS 反向代理时设为 `true`。直连 TLS 自动设置安全 Cookie。 |
| `ECHOLY_TLS_DIRECTORY` | `./tls` | 直连 TLS 时证书目录。 |
| `TZ` | `Asia/Shanghai` | 教师端统计使用的服务时区。 |

- **局域网 HTTP**可通过 IP 加端口访问，无需域名。例如 `http://192.168.1.20:8080`。学生可以选取音频文件回放，浏览器内一键录音需要安全上下文。
- **已有 HTTPS 反向代理**可将代理指向宿主机映射地址和端口。代理与 Docker 在同一宿主机时，可以保留默认的回环绑定。
- **公网直连 HTTPS**可让 Echoly 自己提供 TLS。将浏览器信任的证书链和私钥分别放为 `tls/fullchain.pem` 和 `tls/privkey.pem`，让容器的 `node` 用户（UID 1000）可读取。将域名解析到公网 IP，设置 `ECHOLY_BIND_ADDRESS=0.0.0.0` 和 `ECHOLY_PUBLIC_PORT=443`，放行外部 TCP 443 后运行：

```sh
docker compose -f compose.yaml -f compose.tls.yaml up -d --build
```

浏览器用 `https://你的域名` 访问。若映射为 `8443`，访问时加 `:8443`。更新证书后，用同一组 Compose 文件运行 `restart echoly` 重新加载证书。无论采用哪种方式，都请从学生能够访问的地址打开教师端再生成邀请链接。

### 备份与恢复

备份可在服务运行时进行。服务每次将完整数据写入临时文件并替换正式文件。下例从容器复制当前快照。

```sh
docker compose cp echoly:/var/lib/echoly/state.json ./echoly-backup.json
```

先停服务再恢复，以免运行中的进程用内存数据覆盖备份。以下是 Bash 命令，直连 TLS 部署请给每条 Compose 命令保留相同的 `-f` 参数。

```sh
docker compose stop echoly
docker compose run --rm --no-deps -T echoly node scripts/data.mjs restore - < echoly-backup.json
docker compose up -d
```

使用 PowerShell 7 时，将中间一条换成 `Get-Content -Raw -Encoding utf8 ./echoly-backup.json | docker compose run --rm --no-deps -T echoly node scripts/data.mjs restore -`。恢复前会校验备份格式，并将原数据另存为 `state.json.before-*`。请另行保留教师账号文件及证书。恢复后，使用原教师账号登录，核对班级名称、学生数和学习记录。若使用本机 Node.js，也可用 `node scripts/data.mjs backup <文件>` 或在停服后用 `node scripts/data.mjs restore <文件>`。

## 本机启动

使用 Node.js 20 或更新版本。在 PowerShell 中配置教师账号并启动服务。

```powershell
$env:ECHOLY_TEACHERS = '{"teacher":"替换为你自己的至少8位密码"}'
node server.mjs
```

打开浏览器访问 `http://localhost:8080`。点击「教师端」登录、创建班级，再把生成的加入链接发给学生。学生填写昵称即可学习。教师可以查看学生详情、学习排行、自己名下的班级对比和连词成句专项统计。首答正确率按实际记录的一次作答计算，重复同步使用相同的记录键。

默认仅监听本机。需要让其他设备访问时，可设置 `HOST` 为 `0.0.0.0`，并使用其他设备能访问的地址打开教师端后再复制邀请链接。通过普通 HTTP 使用手机时可选择录音文件，网页麦克风需要浏览器认可的安全上下文。

## 启动配置

| 环境变量 | 用途 |
| --- | --- |
| `ECHOLY_TEACHERS` | JSON 对象，键为教师账号，值为密码。不同账号仅能查看自己创建的班级。 |
| `ECHOLY_TEACHERS_FILE` | 教师账号 JSON 文件路径，可替代 `ECHOLY_TEACHERS`。 |
| `HOST`、`PORT` | 监听地址和端口，默认 `127.0.0.1:8080`。 |
| `ECHOLY_DATA` | 班级数据文件路径，默认 `.echoly/state.json`。每份数据文件由一个服务进程使用。 |
| `ECHOLY_TLS_CERT`、`ECHOLY_TLS_KEY` | 可选的 PEM 证书链和私钥文件。启用直连 HTTPS 时同时设置。 |

学生可从「今日学习」进入下一项新学或复习，也可在词组目录勾选词汇自选背诵。完成活动后可查看本机保存和同步状态。学习计划支持调整每日新词目标并查看未来 7 天复习，学习报告与积分按实际学习记录生成。跟读录音可以在本机回放，录音反馈依据时长、音量和节奏。

教师端按服务器日期显示学生今日状态，可按姓名和状态筛选。「已完成」表示学生今天有同步记录、达到自己的新词目标且已完成今日到期复习；尚未同步的活动待同步后再计入。

教师可在「班级作业」选择单元、题型、题数和截止日期，复制作业链接给学生。班级页面单独统计每份作业的完成比例。学生可从今日学习、练习或今日成长报告重练当天首答错误的题，重练保留原有首答统计。

整词、短语和例句播放原版范音 MP3。自然拼读的点读和连续拆读使用 B 版的辅音提示音，例如 `fuh` 和 `stuh`，以 0.55 倍速播放。元音保持目标音标对应的读法。拆读和逐音节听的相邻分段起点至少相隔 1.2 秒，每段播完还留至少 0.45 秒的跟读停顿，末尾接上 0.9 倍速的原版整词示范。三个词及以上的长短语默认以 0.9 倍速播放原版整句，保持音高。普通 HTTP 可播放这些音频。

可用 `python scripts/generate-pronunciation.py --original-pack <本地音频 ZIP 路径>` 从归档的 `audio/` 目录导入原版范音。脚本保留原版 MP3 音频帧并去除 ID3 元数据。导入后运行 `python scripts/generate-pronunciation.py --align-sequences` 更新跟播音轨和高亮时间，需安装 `miniaudio`、`lameenc` 和 FFmpeg。可用 `--ffmpeg <可执行文件路径>` 指定 FFmpeg。需要重新合成单段时，使用 Piper 和 [LJSpeech 英语音色](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/medium/MODEL_CARD)，运行 `python scripts/generate-pronunciation.py <模型路径> --segments-only`，保留现有整词和例句范音。[模型文件来自 Sherpa-ONNX 发布](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-ljspeech-medium.tar.bz2)。

班级学生的学习记录会同步给老师。自由学习也可在「换设备续学」中选择同步个人学习进度。需要换设备时，在原设备的学习档案中复制续学码，在新设备打开同一班级链接或同一站点的自由学习页，填原昵称和续学码。续学码可读取该学生的学习进度，应由学生自行保管。目标和提醒属于本机偏好。

通过 HTTPS 或本机 localhost 打开后，支持安装的浏览器可把 Echoly 添加到主屏幕。首次在线打开后，离线也可重新进入学习页。教师的新数据和外部配图仍需要网络。

运行 `node scripts/self-test.mjs` 检查教材包、学习规则、班级权限和数据恢复。部署后可访问 `/healthz` 核对服务状态和版本。
