# 青松教师双站生产运维手册

> 文档版本：`v2.1`
> 日期：2026-12-28
> 状态：现行
> 本次概要：按变更范围选择发布目标，补充双站构建、上线核验和回滚清单。

## 1. 边界与目录

[青松原站](https://td.unreached.top/)与[拾光工具箱](https://tools.unreached.cn/)的教师工作区共用硅谷业务后端，浏览器加载各站独立构建的前端。架构和权限边界见[双站专项文档](./TOOLS_AND_TEACHER_SITE.md)。

上海仅发布工具站静态文件，入口为 `/var/www/unreached-tools/current`，业务请求经该站 Nginx 转发到硅谷。上海不保存青松业务库。发布工具站不得影响个人主页、Hermes 或其他服务。

下列目录、systemd 服务、备份和恢复操作均属于硅谷原站。

```text
/opt/teacher-dashboard/current
/etc/teacher-dashboard/teacher-dashboard.env
/var/lib/teacher-dashboard/product-2026-09-16-r2
/var/lib/teacher-dashboard/backups/automatic
```

- systemd 服务：`teacher-dashboard.service`
- 自动备份：`teacher-dashboard-backup.timer`
- Nginx 站点：`td.unreached.top`
- 应用监听：`127.0.0.1:4317`
- 环境变量文件必须为 `root:root`、权限 `600`；不得输出或提交密钥。

## 2. 硅谷原站日常只读检查

```bash
sudo systemctl status teacher-dashboard --no-pager
sudo systemctl status teacher-dashboard-backup.timer --no-pager
sudo journalctl -u teacher-dashboard -n 100 --no-pager
sudo nginx -t
curl -fsS http://127.0.0.1:4317/api/health/live
curl -fsS http://127.0.0.1:4317/api/health/ready
df -h / /var/lib/teacher-dashboard
free -h
```

公网检查：

```bash
curl -fsS https://td.unreached.top/api/health/live
curl -fsS https://td.unreached.top/api/health/ready
curl -sSI https://td.unreached.top/
```

`live` 证明进程可响应；`ready` 同时检查存储和外部能力配置。配置状态不是一次真实 OCR/AI 调用成功的证据。

## 3. 发布新版本

### 3.1 确定发布范围

先记录两站各自的 `current` 实际指向和回滚目标，分别比较当前运行提交与目标 `origin/main` 的差异。检查共享组件、样式和动态加载模块的引用关系。一次包含多类改动时合并各行要求，核对授权覆盖所有发布目标。

| 变更范围 | 硅谷原站 | 上海工具站 |
| --- | --- | --- |
| 共用教师端前端，包括课堂奖励、成长树和共享样式 | 构建并发布 | 同一提交构建并发布 |
| 仅共用业务后端 | 发布并验证接口 | 验证转发、权限和接口兼容性 |
| 仅公开工具 | 保持原版 | 构建并发布 |
| 仅原站专属功能，如管理后台 | 构建并发布 | 保持原版 |
| 业务数据库迁移 | 备份、迁移并校验 | 验证教师工作区接口兼容性，无本地业务库迁移 |

纯文档变更无需发布。单站发布允许两站提交不同，未变更站点仍需按第 3.3 节复核。

### 3.2 构建与切换

1. 只使用已验收并合入 `origin/main` 的提交，记录完整提交号。按 [.node-version](../.node-version) 选择运行时，安装依赖、执行 `npm run lint` 和相关测试。按下表生成所需产物，双站发布时先完成两份构建再切换。不得从临时 worktree 长期运行正式服务。

   | 目标 | 构建命令 | 发布目录 |
   | --- | --- | --- |
   | 原站 | `npm run build` | `/opt/teacher-dashboard/releases/<commit>`，包含应用、运行依赖和 `dist/` |
   | 工具站 | `npm run build:tools` | `/var/www/unreached-tools/releases/<commit>`，仅上传 `dist-tools/` 内的文件 |

2. 硅谷按[运行时规范](./NODE24_UNIFICATION.md)为应用、DSH 和备份选用同版 Node。按当前锁文件，在新发布目录执行 `npm ci --legacy-peer-deps --no-audit --no-fund`，再执行 `npm ci --prefix agent --no-audit --no-fund`，不复用旧版原生模块。重启前核对批改、材料、资料处理任务及助手会话，避免中断正在执行的工作。
3. 涉及迁移时，按[数据迁移手册](./WEB_DATA_MIGRATION_RUNBOOK.md)先演练，停写后使用 SQLite 在线备份创建独立手工恢复点。校验清单、数据库完整性、关键计数及引用文件后再迁移，迁移后复核。第 5 节的自动任务不能替代该恢复点。
4. 双站发布先确认新后端兼容仍在线的旧前端。原子切换硅谷 `/opt/teacher-dashboard/current`，按授权启动或重启 `teacher-dashboard`，通过原站核验后再切换上海。若新旧版本不兼容，先明确停写窗口与回滚方案。
5. 上海先逐项核对静态文件清单和 SHA-256，再原子切换 `/var/www/unreached-tools/current`。仅更新静态文件无需重启 Nginx 或硅谷服务。保留两站原发布目录。

### 3.3 发布核验与交付

- [ ] **版本**　在两台主机分别用 `readlink -f` 核对各自的 `current`。硅谷还需核对服务主进程的实际工作目录。与本次各站目标逐一比对。
- [ ] **公网资源**　从两个公网首页分别追踪入口脚本、样式和本次改动涉及的动态模块，与各自发布产物逐项比对 SHA-256。工具站内部教师界面按需加载，必须追踪入口引用的教师模块及相关样式。只检查公开首页无法验证教师界面。
- [ ] **原站服务**　执行第 2 节检查，核对服务、备份定时器、异常重启次数、回环与公网健康，以及未登录业务接口的权限响应。
- [ ] **工具站服务**　核对公开工具可打开、`/api/devices/status` 正常响应、未授权设备访问教师业务接口被拒绝。涉及后端变更时验证两站接口兼容性。
- [ ] **交付**　逐站记录发布前后提交、资源核验、服务状态和回滚目标。未切换的站点说明原因。缺少授权账号、真机或校园现场验证时单列待验收项，不能把资源核验当作登录后业务验收。

### 3.4 异常与回滚

- 任何受影响站点未通过核验，停止后续切换，报告已上线范围、失败点和当前版本。核对回滚授权及新旧前后端、数据库兼容性。
- 仅工具站静态文件异常时，经授权将上海 `current` 原子切回已记录的上一版，复查公网入口、教师模块和接口。无需恢复业务数据。
- 原站异常时，确认旧代码能读取当前数据库并服务仍在线的工具站，再按授权切回旧目录、重启并复核两站。涉及不兼容迁移时先停写并保留新增数据，按第 5 节另行确认恢复方案，禁止直接覆盖现库。

## 4. 服务操作

```bash
sudo systemctl restart teacher-dashboard
sudo systemctl stop teacher-dashboard
sudo systemctl start teacher-dashboard
sudo systemctl enable --now teacher-dashboard
sudo systemctl enable --now teacher-dashboard-backup.timer
sudo systemctl start teacher-dashboard-backup.service
```

重启前先确认没有正在提交的长任务。应用启动会把遗留的进行中任务标记为中断，由用户重试；不会把半完成结果标为成功。

## 5. 备份与恢复

自动任务每天 03:15 检查数据；无变化时跳过，有变化时生成并验证快照，仅保留最近两份成功的自动快照。升级前手工恢复点不参与自动清理。

手动触发自动备份任务（仍遵循自动保留策略）：

```bash
sudo systemctl start teacher-dashboard-backup.service
sudo journalctl -u teacher-dashboard-backup.service -n 100 --no-pager
```

恢复必须停止写入并落入全新目录：

```bash
sudo systemctl stop teacher-dashboard
cd /opt/teacher-dashboard/current
sudo -u teacher-dashboard /opt/teacher-dashboard/runtimes/node-v24.22.1-linux-x64/bin/node --import tsx server/scripts/verifyProductData.ts <snapshot>
sudo -u teacher-dashboard /opt/teacher-dashboard/runtimes/node-v24.22.1-linux-x64/bin/node --import tsx server/scripts/restoreProductData.ts <snapshot> <new-target>
```

随后把环境文件中的 `APP_DATA_ROOT` 指向新目录，启动服务并验收。禁止把快照覆盖到原目录，禁止普通复制在线 SQLite。

## 6. 硅谷原站 Nginx、证书与 DNS

- 阿里云 DNS：`td.unreached.top` 的 A 记录指向 `43.172.77.153`。
- 腾讯云实例防火墙与 UFW 均需放行 80/443；2026-09-16 曾因云防火墙缺少 443 导致公网 TLS 握手无法到达 Nginx。
- Nginx 只代理到 `127.0.0.1:4317`，上传限制为 82 MiB，请求读取/发送超时为 600 秒。
- Let's Encrypt 证书由 Certbot 管理；到期日以当前证书为准。续期检查：

```bash
sudo certbot renew --dry-run
systemctl list-timers --all | grep certbot
```

证书或 Nginx 变更前先运行 `sudo nginx -t`。域名故障时先区分权威 DNS、公共递归解析、证书和应用回环健康，不用重启应用掩盖 DNS 问题。

## 7. 故障处理

### 应用 502/不可达

1. 查 `systemctl status` 和 `journalctl`；
2. 查回环 `live/ready`；
3. 查 4317 是否只监听回环；
4. 查 Nginx 配置和日志；
5. 只有确认根因后才重启。

### 磁盘或内存告警

- 先查上传、快照、日志和发布目录各自占用；不得直接删除未知目录。
- 2 GB 实例依赖交换空间吸收短时峰值，交换空间不是长期内存容量。
- 删除历史手工恢复点、数据目录或旧发布目录前，必须列出精确目标、可恢复性并取得批准。

### AI/OCR 异常

区分密钥/配置、请求格式、供应商排队、限流、超时和模型输出问题。`ready` 只验证配置存在；供应商真实调用失败时保留原始证据、任务状态和人工重试入口。

## 8. 安全边界

- 公网只开放 80/443；SSH 使用独立公钥，禁止把私钥放入仓库或聊天。
- 登录、API 和上传文件保持同源；未登录业务接口应返回 401。
- 生产密钥只存于服务器环境文件，不写入 systemd unit、Nginx 配置或文档。
- 服务器下线、数据跨境策略变化或新用户扩大前，重新评估备份、合规与容量。

## 9. 修改历史

| 版本 | 日期 | 状态 | 修改概要 |
| --- | --- | --- | --- |
| v1.x | 2026-09-08 至 2026-09-12 | 已归档 | MacBook、Cloudflare Tunnel 和备案期间本地运行方案。 |
| v2.0 | 2026-09-16 | 历史 | 改为腾讯云硅谷、Nginx、systemd、Let's Encrypt 和服务器产品快照运维。 |
| v2.1 | 2026-12-28 | 当前 | 增加双站发布范围、构建顺序、独立核验和回滚规则。 |

## 教学助手运行与发布补充（2026-10-27）

助手由原应用管理DSH子进程，不新增常驻系统服务。必须同时安装agent依赖，并保留Nginx的HTTP/1.1及WebSocket升级头。聊天SSE使用X-Accel-Buffering: no；模型管理的专用升级路径是/api/assistant/manage/api/remote.mux，应用层检查登录、owner与同源。

发布前除现有批改/材料/资料任务外，也要检查各工作区assistant会话JSON中的queued/running状态，避免中断正在使用的对话。手工产品快照应在停写后创建并校验；它包含system下DSH配置/凭据及工作区会话，不得把其中的文件、模型密钥或管理启动凭据输出到日志或聊天。恢复或回滚需明确授权，保留旧发布，不以恢复数据库代替代码切换。真实模型验证由用户在已登录助手中进行；代理fixture通过不代表供应商连通或回答质量已验收。

## 发布目录保留规则（2026-10-28，用户已确认）

- releases在验收后只保留当前运行版和一个明确可回滚的上一版；新候选刚上线、尚未验收时，允许临时额外保留原稳定版，验收后收敛回两版。不要为每次代码迭代永久复制一套依赖。
- 删除前列明确完整目录清单，核对current与回滚目标、Git main可恢复性、目标没有生产数据库/上传资料，采用完整白名单路径；不使用前缀通配或删除未知目录。当前版本改变时停止清理。
- 更老代码由Git与锁文件重新构建；生产数据在/var/lib/teacher-dashboard下，备份独立按恢复原则管理。不得把本规则应用到手工恢复点或用户数据。
- 2026-10-28已按单独确认清理23个旧发布，释放约19.9GB；完整记录见ASSISTANT_CONNECTION_RECOVERY.md和服务器审计文件。后续清理继续记录实际删除、保留目标和健康结果。


## 2026-10-29 材料/管理员参数整合发布补充

- 应用PR #101，生产75cd981；完整证据以PROJECT_HANDOFF.md当前记录为准。当前生产实际9个SQLite，旧手工恢复点为1317文件/8库。不能继续把历史8库数量写死为现库校验条件；先核对原库无缺失，再以停写时实际集合比较完整性、外键、schema和计数。
- 助手Office读取使用独立 `/opt/teacher-dashboard/runtimes/assistant-office-py-v1/bin/python`，python-docx1.2.0/python-pptx1.0.2；由环境变量QS_ASSISTANT_PYTHON指定。PADDLEOCR_PYTHON不随本次改变。新服务器应先准备相应解释器/库并验证Kit/WASM、字体；不依赖Codex本机目录。
- 配置回切记录仅含QS_ASSISTANT_PYTHON此前的非秘密值，存于root受限运维目录；不复制或打印完整环境文件和凭据。代码回切不等于恢复数据库，也不保证撤回新版本运行后用户产生的新数据。
- 本次未改Nginx，未新增数据备份，未清理release；新75cd981和原三份release暂存，后续删除需另列清单获批。正式站网页及真实模型效果仍由用户验收。
