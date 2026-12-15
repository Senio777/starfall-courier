# 星夜邮差源码

这是可独立开发的 Phaser / TypeScript / Vite 项目。公开仓库根目录是直接游玩的 GitHub Pages 产物，完整工程放在 `source/`，两者在同一次发布中更新。

## 不用 git clone 也能拿到

- 在仓库页面选择 **Code → Download ZIP**，解压后进入 `starfall-courier-main/source`。
- 或直接下载：[main 分支 ZIP](https://codeload.github.com/Senio777/starfall-courier/zip/refs/heads/main)。
- 只想阅读或取一个文件：[浏览 source](https://github.com/Senio777/starfall-courier/tree/main/source)，打开文件后点 **Raw**。
- GitHub 线路不通时，可直接使用本次交付的本地 `StarfallCourier-source-v0.8.0.zip`，它包含同一份完整工程。

不需要租服务器、Mac 或 Xcode。开发推荐 Node.js 24，也支持 22.12 或更新版本；首次安装 npm 依赖需要网络连接。

## 运行

在解压后的工程目录，也就是有 `package.json` 的目录打开终端：

```powershell
npm ci
npm test
npm run dev
```

打开终端显示的 `http://localhost:4180/`。开发服务不注册离线缓存。已有该地址旧版缓存时，建议使用新的浏览器配置或清除该**本地预览地址**的缓存；不要清除正在游玩的正式站点存档。

构建可离线安装的版本：

```powershell
npm run build
npm run serve
```

`dist/` 是可上传到静态托管服务的成品。iPhone 的主屏幕安装与离线功能需要 HTTPS 正式网址；本地 HTTP 主要用于电脑调试。

## 工程结构

- `src/simulation.ts`：战斗、升级与保存状态。
- `src/scene.ts`、`src/art/`：Phaser 场景与原创美术。
- `src/main.ts`、各 CSS：菜单、HUD 与手机操作。
- `src/audio.ts`：本地 Web Audio。
- `src/nightbook.ts`、`src/storage.ts`：手记、轨迹与备份。
- `src/telemetry.ts`、`src/performance.ts`：本机统计与动态特效预算。
- `public/`：图标、本地字体与字体授权。
- `tests/*.test.ts`：`npm test` 执行的规则、存储与音频测试。
- `tests/*playtest.js`：供 Playwright 执行的浏览器验收函数，截图输出路径已改成相对工程的 `docs/`。
- `tools/build-pwa.mjs`：离线缓存生成；`tools/server.mjs`：成品预览。

源码包不含依赖目录、打包成品、个人存档、发布凭据或内部备份。请先运行 `npm ci`。字体使用 SIL Open Font License；完整授权与来源位于 `public/fonts/`。图标与原创游戏画笔均保留源文件。
