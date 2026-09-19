# dsh-right-sidebar intent and migration archive

The current realization extends the official `@deepseek-ai/dsh-client-ui-sidebar-right` and DockKit in DeepSeek Harness. This repository preserves the [user intent](.intent/state/STATE.md), migration decisions and historical implementation; it does not provide a second sidebar runtime for current Hosts.

## Operations

Set `DSH_CHECKOUT` to the selected official Host checkout. `bash scripts/setup.sh --check` inspects that checkout without changing source, profiles or services. `--install` is rejected: the historical package has no DSH Bundle or Client metadata and must not be added to a current profile.

Historical source, tests and the alpha.2 patch remain under [packages/dsh-right-sidebar](packages/dsh-right-sidebar/README.md) as recovery evidence. `build` and `typecheck` require the compatible historical Host and prepared repository-local tools; they are not current Host installation steps. `scripts/uninstall.sh --check` inspects an existing legacy installation. Its explicit `--remove` path is only for a receipt-matched legacy Host after dependent features are removed; never use it to reverse the official sidebar's implementation.

No repository operation restarts services. Activation of an enhanced official Host and consumer adapters requires separate profile inventory and browser verification.

## Browser migration

The official sidebar reads the original `@dsh-external/dsh-right-sidebar/workbench/1` storage key without deleting or rewriting it. A selected source Session supplies tab ownership; `viewId` becomes the official tab kind and the opaque descriptor is `{ instanceId: old.id, descriptor: old.restoreDescriptor }`. Multiple source candidates require an explicit choice and cannot overwrite a current Workspace layout. Feature adapters own descriptor validation and restoration; this archive does not mount renderers or a parallel layout tree.

本仓库保留独立 Git、意图记录和旧实现证据。新 Host 的唯一 sidebar/layout/navigation 权威是官方 sidebar、DockKit 与 layout；此包不再向新 profile 提供 Bundle 或 Client。检查入口只读，安装入口明确拒绝。旧浏览器存储保留原始字节，迁移通过来源 Session 明确归属 Workspace；业务 renderer 与恢复描述符由迁移后的消费者适配。
