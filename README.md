<p align="center"><img src="assets/icon.png" width="112" height="112" alt="Codex VSCode Diff · 紫色像素猫"></p>

# Codex VSCode Diff

**[简体中文](README.md)** · [English](README.en.md)

在 Codex 对话的修改清单里点击文件名，直接定位到 VS Code 原生差异视图中的这个文件。再次点击同轮的其他文件时，会在同一标签页内跳转。点击“查看修改”仍可浏览整轮补丁。列表保留新增、删除和修改文件。每个片段的 `@@` 头标出了原文件和新文件的行号。

**接入方式**  这是独立开发的第三方扩展。首次启用需要你确认备份并修改本机 Codex 扩展的 Diff 入口与文件点击事件。卸载前可通过命令面板恢复原版。

## 安装与使用

1. 在桌面版 VS Code 中安装 [OpenAI Codex](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt)，打开本地受信任的项目。
2. 从 [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=codetin.codex-vscode-diff) 安装本扩展，也可以在扩展面板中搜索 `@id:codetin.codex-vscode-diff` 或执行下方命令。
3. 点击「启用原生 Diff」，再点击「重新加载窗口」。若错过提示，运行命令 `Codex VSCode Diff: 启用原生 Diff`。
4. 在 Codex 对话中点击查看修改。原生标签标题为「Codex · 本轮修改（补丁片段）」。

```sh
code --install-extension codetin.codex-vscode-diff
```

如果你安装过旧的 `localtools.codex-vscode-diff`，先卸载旧扩展，再安装此版本，避免两个扩展注册同名命令。启用时会识别旧版接入代码，并沿用已验证的原版备份。

## 接入与恢复

Codex 的独立 Diff 按钮由内部方法处理。首次启用会备份本机 Codex 扩展目录下的 `out/extension.js` 为 `out/extension.js.before-native-diff`，再给该方法加上对本扩展的调用。文件定位还会备份并适配 Codex 的 Webview 文件列表脚本（备份后缀同为 `.before-native-diff`），将点选路径随补丁传递。无法识别列表脚本时，仍可使用原生列表。旧版手工补丁只在入口和原版备份的校验值都匹配时迁移。

启用后，每次启动和扩展列表变化时都会检查本机 Codex 安装位置。兼容的新版本会自动接入，按提示重载窗口即可。若方法结构发生变化、入口与备份冲突或目录不可写，扩展会报告原因。使用 `Codex VSCode Diff: 查看接入状态` 可以检查当前版本和入口状态。

**卸载前**运行 `Codex VSCode Diff: 恢复 Codex 原版 Diff` 并重新加载窗口，即可恢复入口与文件列表脚本并关闭自动接入。直接禁用或卸载本扩展后，已接入的入口会回退到 Codex 原面板，磁盘上的入口修改会保留。若已经卸载，可以装回扩展后执行恢复命令。

## 范围

- 两侧使用只读虚拟文档。内容取自 Codex 传递的统一差异补丁，只展示补丁中的上下文。原生编辑器行号按片段计数，查看原文件位置请参考 `@@` 头。
- 接管独立 Codex Diff 标签页。对话里的内嵌预览仍由 Codex 处理。需要 Codex 专属评论控件时可恢复原版。
- 补丁只在当前窗口内存中处理，关闭标签后释放对应缓存。重载前打开的旧标签可从对话重新打开。无法解析、二进制、纯重命名、过大的补丁或原生命令异常均回退到原面板。
- 适用于本地受信任的桌面窗口。使用 VS Code 内部命令 `_workbench.openMultiDiffEditor`，兼容性取决于 VS Code 及 Codex 的实现。测试环境为 macOS arm64、VS Code 1.150.0、Codex 26.1204.51411 的入口。远程窗口和浏览器版不在支持范围。
- 安装包包含本扩展的代码、图标与说明，Codex 由用户单独安装。

## 开发

使用 Node.js 22 或更高版本。运行 `npm test` 执行测试。安装 `@vscode/vsce` 后，运行 `npm run package` 生成 VSIX。
