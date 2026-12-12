<p align="center"><img src="assets/icon.png" width="112" height="112" alt="Codex VSCode Diff purple pixel cat"></p>

# Codex VSCode Diff

[简体中文](README.md) · **[English](README.en.md)**

By default, clicking a changed file in Codex chat shows its diff in VS Code’s native multi-file diff editor. Select another file from the same turn to jump to it in the same tab. You can also use the Codex diff viewer or open files directly.

**Before you enable it**  This independent third-party extension asks for permission to back up and modify the diff handler and the file list’s click handler in your local Codex installation. You can restore the original files from the Command Palette before uninstalling.

## Install and use

1. Install [OpenAI Codex](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt) in desktop VS Code and open a trusted local workspace.
2. Install [Codex VSCode Diff from the Marketplace](https://marketplace.visualstudio.com/items?itemName=codetin.codex-vscode-diff), search for `@id:codetin.codex-vscode-diff` in the Extensions view, or run the command below.
3. Select **启用原生 Diff** (Enable native diff), then **重新加载窗口** (Reload window). If you missed the prompt, run `Codex VSCode Diff: 启用原生 Diff` from the Command Palette.
4. Click a changed file in Codex. Look for the tab titled **Codex · 本轮修改（补丁片段）** (Patch excerpts from this turn).

```sh
code --install-extension codetin.codex-vscode-diff
```

If you installed the old `localtools.codex-vscode-diff` build, uninstall it first. Both versions register the same commands. The new version recognizes the previous integration and reuses the original backup after verifying it.

## Diff viewer and file clicks

These settings require version 1.1.0 or later. To try the GitHub build, download the [1.1.1 VSIX](https://github.com/codetin/Codex-VSCode-Diff/raw/main/dist/codex-vscode-diff-1.1.1.vsix) and run **Extensions: Install from VSIX** in VS Code. Reload when prompted after enabling or upgrading.

Search for `@ext:codetin.codex-vscode-diff` in VS Code Settings. Both settings take effect on the next click and work independently.

| Setting | Default | Alternative |
| --- | --- | --- |
| `codexVSCodeDiff.diffViewer` | `native` uses VS Code’s native diff editor | `codex` uses the built-in Codex diff viewer |
| `codexVSCodeDiff.fileClickAction` | `diff` opens the selected viewer | `file` opens the local file directly |

Starting in 1.1.1, clicking the **Edited filename** header for a single file follows the file click setting. The **View changes** button and multi-file headers always open the selected diff viewer. If a file was deleted, cannot be opened, or the file row cannot be identified, you still get the diff. Cmd/Ctrl-click keeps its usual Codex behavior. Choosing `codex` keeps the integration active so you can still open files directly.

## How it works

When you enable the extension, it backs up `out/extension.js` in your local Codex installation as `out/extension.js.before-native-diff`. It then adds a call to the native viewer in Codex’s diff handler. To pass the selected file path along with the patch, it also backs up and modifies the script that renders the file list in the Codex webview. That backup uses the same `.before-native-diff` suffix.

If the extension cannot identify the file list script, you can still open the native list of changes. The extension migrates a known manual patch only when the checksums of both the patched file and its original backup match.

After you enable the integration, it checks the local Codex installation at startup and when the list of installed extensions changes. It reapplies the integration to compatible Codex updates. Reload the window when prompted. If the handler has changed, a backup conflicts with the installed files, or the directory is read-only, the extension reports the problem. Run `Codex VSCode Diff: 查看接入状态` (Check integration status) to see the detected version and status.

## Restore the original Codex view

**Before uninstalling**, run `Codex VSCode Diff: 恢复 Codex 原版 Diff` (Restore the original Codex diff) and reload the window. This restores the diff handler and file list script and turns off automatic integration.

If you disable or uninstall the extension without restoring first, the modified handler falls back to the original Codex panel. The changes to the local Codex installation remain on disk. Reinstall Codex VSCode Diff to run the restore command.

## Scope and limitations

- Both sides of the diff are read-only virtual documents. They contain only the lines included in the patch from Codex. The editor numbers lines within these excerpts. Use the `@@` hunk headers to find the original and updated line numbers.
- Codex still renders inline previews in chat. Set the viewer to `codex` to use Codex’s review comments.
- Patches stay in memory in the current window. Closing a tab releases its cached patch. After a window reload, reopen the patch from the conversation.
- The original panel opens for unrecognized patches, binary changes, rename-only changes, oversized patches, or a failed native editor command.
- The extension supports trusted local workspaces in desktop VS Code. Remote windows and browser sessions are unsupported. It uses VS Code’s internal `_workbench.openMultiDiffEditor` command, so compatibility depends on VS Code and Codex. The integration was tested on macOS arm64 with VS Code 1.150.0 and the Codex 26.1204.51411 diff handler.
- The VSIX includes this extension’s code, icon, and documentation. Install Codex separately.

## Development

Use Node.js 22 or later. Run `npm test` to run the tests. With `@vscode/vsce` installed, run `npm run package` to build the VSIX.
