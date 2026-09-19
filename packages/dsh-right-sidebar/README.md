# @dsh-external/dsh-right-sidebar — historical implementation

This package preserves the external sidebar source and tests for legacy Host maintenance and migration evidence. It has no `dsh` Bundle or Client metadata and is not an installable sidebar for current DeepSeek Harness profiles.

The current implementation belongs to official `@deepseek-ai/dsh-client-ui-sidebar-right`, `ui-dockkit` and `ui-layout`. Consumers use `ctx.sidebarRight` and the official tab seats; `ctx.rightSidebar`, `rightbar.view` and the historical `details` occupant are not composed alongside them. See the [intent authority](../../.intent/state/STATE.md) and [official-base decision](../../.intent/logs/2026-09-14-official-sidebar-base.md).

## Recovery and migration

The retained [Host patch](patches/deepseek-harness.patch) targets the historical alpha.2 Host only. It is not applied by setup and must not be forwarded onto an official-sidebar Host. Historical `/client` declarations describe that old implementation; current consumer adapters must import the official package.

The legacy storage key is `@dsh-external/dsh-right-sidebar/workbench/1`. Import preserves original bytes, explicitly attributes the saved tree to its source Session and stores each feature payload as `{ instanceId: old.id, descriptor: old.restoreDescriptor }`, with the original `viewId` as official tab kind. Unavailable feature providers leave placeholders. A failed import does not delete recoverable data.

Build and typecheck from the repository root only with a compatible historical Host and prepared local dependencies. These operations do not install a profile or activate a realization. The root [operation guide](../../README.md#operations) distinguishes current read-only inspection from receipt-matched legacy removal.

本包仅保留旧版实现用于维护与迁移核验，不再安装到新 Host。官方 sidebar、DockKit、layout 分别拥有标签生命周期与导航、唯一布局树、几何与普通宽度。旧 runtime、slot、Bundle 和 Host patch 不与官方实现并行加载；迁移适配器只读取旧数据并交给官方权威持有。
