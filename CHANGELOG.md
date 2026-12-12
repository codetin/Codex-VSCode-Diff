# Codex VSCode Diff

## 1.1.1

- 修复点击单文件标题时忽略「直接打开文件」设置的问题。右侧「查看变更」仍打开所选 Diff。
- Fixed single-file headers ignoring the direct-open setting. The separate View changes button still opens the selected diff viewer.

## 1.1.0

- 独立选择 Diff 查看器和文件行的点击操作。默认仍使用原生 Diff 并定位到所选文件。
- Choose the diff viewer and file click action independently. The default still reveals the selected file in VS Code’s native diff editor.

## 1.0.3

- 新增英文版 README，在 GitHub 和 Marketplace 说明顶部提供中英文切换链接。
- Added an English README and links to both languages on GitHub and the VS Code Marketplace.

## 1.0.2

- 点击修改清单中的文件直接定位其 Diff，同一轮修改复用原生标签页。
- 支持新增、删除、重命名、同名不同目录的文件。路径不明确时展示列表。
- 备份并适配 Codex 文件点击事件，支持从原有版本迁移和恢复。

## 1.0.1

- 在 Marketplace 使用发布者 ID `codetin`，新增透明背景的像素猫图标。
- 兼容从本地版 `localtools.codex-vscode-diff` 迁移，沿用原始备份。
- 增加命令行安装和恢复说明。

## 1.0.0

- 首个本地版本，支持原生多文件差异、自动适配和一键恢复。
