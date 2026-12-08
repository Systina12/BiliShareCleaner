# BiliShareCleaner

一个轻量级油猴脚本，清除 B 站分享链接中的追踪参数，将分享内容整理为简洁的 `标题 链接` 格式并写入剪贴板。

## 功能

- 拦截 B 站视频页（`/video/*`）与播单/稍后再看页（`/list/*`）的分享按钮（含复制链接、QQ、微信等 `[id^="share-btn-"]`）及播放器右键“复制视频地址”。
- 移除 `spm_id_from`、`vd_source` 等追踪参数和评论锚点，按需保留合法的 `p`（分 P）、`t`（时间定位）以及 `/list/` 页面中的 `bvid`。
- 支持分享面板“精准空降”勾选及播放器右键“复制视频地址(精准空降)”，自动读取当前播放进度。
- 复制后在页面顶部显示轻提示反馈，并兼容 `GM_setClipboard`、`GM.setClipboard` 与 `navigator.clipboard.writeText`。

## 安装与更新

安装前请先准备 Tampermonkey、Violentmonkey 或 Greasemonkey 扩展，然后安装仓库最新 Release 中的 `BiliShareCleaner.user.js`（自动更新默认指向 `releases/latest/download/BiliShareCleaner.user.js`，发版时请将 `BiliShareCleaner.user.js` 上传为 Release 资产）。

> 从 v2.0.x 升级到 v2.1.0 时，因 `@namespace` 已从默认模板值迁移至仓库地址，建议先卸载旧版本脚本再安装新版本以避免重复安装。

## 运行测试

```bash
node --test BiliShareCleaner.test.js
```

