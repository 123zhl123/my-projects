---
name: orca-chat-visuals
description: 在工作台会话中以内联 HTML 页面展示图表、示意图、表格、报告或界面稿，帮助用户理解回答。仅在设置了 ORCA_CHAT_SCRATCH_DIR 环境变量时可用。
user-invocable: false
---

# 会话内联可视化

工作台可以在回复中展示 HTML 页面。可视化能让答案更清楚时就使用。

## 编写页面

- 保存到 `ORCA_CHAT_SCRATCH_DIR` 指定的目录（用 `printenv ORCA_CHAT_SCRATCH_DIR` 查看，PowerShell 用 `$env:ORCA_CHAT_SCRATCH_DIR`）。未设置或不可写时跳过可视化。此目录属于当前会话，保留时间与会话一致；属于项目的文件应保存到工作区。
- 每个可视化对应一个完整 HTML 文件，直接放在此目录下，小于 512 KB，每次使用新文件名，如 `latency-by-region-7c1e.html`。名称只能包含字母、数字、`.`、`_`、`-`，以 `.html` 结尾。
- 样式、脚本和数据内联。库和字体只允许从 cdn.jsdelivr.net、unpkg.com、cdnjs.cloudflare.com、esm.sh、fonts.googleapis.com 和 fonts.gstatic.com 加载。页面不能发起网络请求；图片使用内联 SVG 或 `data:` URL。
- `<audio>`、`<video>` 在这里不能加载媒体，包括 `data:` URL。分享录音时，将其作为独立文件保存到 `ORCA_CHAT_SCRATCH_DIR`，在回复中给出路径；只有用户希望纳入项目时才保存到工作区。
- 不按视口高度（`100vh`）设置尺寸，工作台会根据内容调整框架。
- 表面、文字、控件使用工作台主题变量；悬停的 `--accent` 与 `--accent-foreground` 配对使用。固定配色 CSS 只作用于对应界面稿。工作台会实时更新主题变量与 `color-scheme`；图表使用 `--chart-1` 至 `--chart-5`。
- HTML 也应能在普通浏览器阅读：每次使用主题变量都给出配对备用值，如 `background:var(--background,#fff);color:var(--foreground,#171717)`。脚本读取图表颜色也要有备用值，例如 `getComputedStyle(document.documentElement).getPropertyValue('--chart-1').trim() || '#2563eb'`。不在 `:root` 重定义工作台变量，否则会覆盖查看器实时主题；本地颜色另取变量名。
- 可用变量：`--background`、`--foreground`、`--card`、`--card-foreground`、`--popover`、`--popover-foreground`、`--primary`、`--primary-foreground`、`--secondary`、`--secondary-foreground`、`--muted`、`--muted-foreground`、`--accent`、`--accent-foreground`、`--destructive`、`--destructive-foreground`、`--border`、`--input`、`--ring`、`--radius`、`--font-sans`、`--font-mono`，以及 `--chart-1` 至 `--chart-5`。

## 展示页面

文件已存在后，在回复的代码块之外单独一行写：

::orca-visual{file="latency-by-region-7c1e.html" title="各区域延迟"}

`file` 只能是文件名，不能是路径；`title` 可选。每次回复最多 8 个。
