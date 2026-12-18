# 工作台本地 macOS 构建的凭证存储

工作台打包入口在加载共享模块之前检查自身签名元数据。macOS 上，bundle ID 为
`local.codex.expression-client` 且 `TeamIdentifier=not set` 的包自动启用
Chromium `use-mock-keychain`，直接点击 `.app`、增量更新重启和 browser sidecar
均适用。无需启动脚本额外传参，也无需 Linux 专用的 `password-store=basic`。
有 Apple Team ID 的包、其他 bundle ID 和非 macOS 平台保持原有存储方式。
读取签名只运行 `codesign -dv`，不查询或修改登录钥匙串；若读取失败则停止启动，
要求显式选择存储方式，避免在不确定时降级保护或触发授权。
首次应用改造需更新 main（全量构建、`--only all` 或 `--only main`）；
只替换 renderer 或链接 CLI 源码不会更新旧主入口。

`CODEX_WORKBENCH_KEYCHAIN` 支持 `auto`（默认）、`mock`、`system`。
`system` 明确移除 mock 开关，恢复系统钥匙串，此时本地重签仍可能需要密码授权。
覆写必须在每次启动前设置；Finder/Dock 使用启动时继承的环境。
`fast_update.py` 和 `install_app.py` 保留调用者显式设置的这个变量。
开发时未打包的 Electron 默认不因签名自动切换，可显式选择 `mock`。

mock 模式采用 Chromium 内置固定密钥，`safeStorage` 和持久浏览器 Cookie
可跨重启及重签名解密，但只提供混淆保护。能读到文件的人也能解密。
诊断如实报告此限制，不会误称系统钥匙串不可用或数据没有加密。
要求真实密钥保护的浏览器密码保险库会按照原有策略禁用，插件 secrets
也会拒绝新的写入；不会为了免密而放宽这些安全限制。普通 Cookie 和
API 凭证仍可使用加密读写。

切换存储方式不会自动解密迁移旧系统钥匙串数据。旧 Cookie 可能被 Chromium
丢弃，旧 API key、代理密码或其他密文可能需要重新录入。切回系统存储也同样
可能需要重新登录。程序不会为迁移而访问旧 Safe Storage 密钥。
从外部 Chrome 导入 Cookie 的流程仍使用原来的外部解密方式，可能需要 Chrome
钥匙串授权；本改造只避免工作台自身 OSCrypt/Safe Storage 的密码弹窗。

本地证书稳定的 designated requirement 不等于 Safe Storage partition 稳定。
无 Apple Team ID 的本地自签应用可能按变化的 `cdhash:` 匹配，不能依赖
`unsigned:` 或“允许所有应用访问”实现跨重签免密，也不应推荐修改登录钥匙串
partition 作为永久解决办法。

本次验证针对当前 Electron/Chromium 版本；升级 Electron 后应重跑
`node scripts/test_mock_keychain.mjs`。脚本要求先构建当前 main，仅读取正式
安装作为临时副本的来源，在独立 HOME/数据目录中两次零参数启动副本，
修改 asar 并重签，核验密文、Cookie、runtime 就绪及隐藏状态，随后回收
自己的进程、launchd daemon 和临时目录。不能承诺未来 Chromium 永不调整
测试开关或内置密钥。
