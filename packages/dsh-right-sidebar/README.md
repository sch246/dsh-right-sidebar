# @dsh-external/dsh-right-sidebar

`0.2.0` 为启用的 DeepSeek Harness 原生侧栏提供工作区分组。原生 provider 是唯一布局、排序、选择、导航历史和 occurrence owner；本包不注册 `details`、全局控件或另一套布局。

当前 browser entry 发布 `ctx.sidebarRightGrouping`、根作用域业务 Factory 和只读恢复枚举。`ctx.rightSidebar.registerView` 已接真实原生 registry 与 keyed body/title slots；`ctx.rightSidebar.native` 直接引用已启用的原生公开服务；本包不保留旧 `0.1.x` tree API。旧 tree、store、panel、toggle、ledger 和 Host 补丁已删除，历史源码保留在 Git 与意图归档。

## Grouping service

类型由 `@deepseek-ai/dsh-client-ui-sidebar-right/client` 的 `SidebarRightGrouping` 定义，本包实现 provider：

```ts
await ctx.sidebarRightGrouping.resolve(sourceSessionId, { signal })
// { status: 'workspace', workspaceId } | { status: 'none' }
```

Promise 等待所需 registry baseline，拒绝表示失败。`revision` 是只读 observable：readiness、成员归属或 Session parent 变化会使旧解析失效，标题、cwd、投影和排序不改变分组。原生调用者拥有选择 revision、取消和最终 layout group identity，本包不再映射一份 group id。

直接成员由 Host Workspace registry 确认；child 按公开 catalog 的 `parentId` 查找最近注册祖先。业务 source 始终保留原 child。已知 root 无注册归属才返回 `none`；未知来源、缺失祖先、环、多个 Workspace 同时声明成员或 Workspace registry error 均拒绝，不借用当前 Session 或路径。

Public Session catalog 只公开 readiness，没有初始失败轴：尚未到达的 catalog 会继续等待调用者 signal 或 provider teardown。原生 workspace 模式必须等 provider 与归属就绪，不能在此期间建立临时 Session layout。

## Build and profile operations

从仓库根目录运行；Host 必须提供 `SidebarRightGrouping` 公开声明。目标基础版本为 Harness `0.2.1-alpha.1`，并需要组合升级的 native grouping 接口，不能宣称 vanilla `5badb15009` 已支持。

```bash
DSH_CHECKOUT=/absolute/prepared-harness pnpm typecheck
DSH_CHECKOUT=/absolute/prepared-harness pnpm test
DSH_CHECKOUT=/absolute/prepared-harness pnpm build
DSH_CHECKOUT=/absolute/prepared-harness DSH_HOME=/absolute/private-home DSH_PROFILE=web bash scripts/setup.sh --install
```

构建只替换本包 `lib/` 和本仓库单包依赖链接。安装/移除使用正常 `dsh plugin` 事务，完整操作入口见 [root README](../../README.md#workspace-operations)。Host 源码和 provider 始终保留，不回撤旧 patch receipt，不手工删除链接，不清除存储，不重启服务。

`rightSidebar.feature` Factory 单独声明根作用域 `rightbar.view` / `rightbar.title`，业务 renderer 仅接收 `instanceId`；原生 tab body/title adapter 按 `viewId` 渲染它。Factory 生命周期释放其声明与注册，不建立布局或 occurrence 状态。

`readLegacyFeatureRecovery(storage)` 接受 Storage 读取操作，返回 `entries` 与 `issues`。每项提供原始 `location`、`viewId`、`title`、`descriptor` 和明确源归属；workspace 记录缺少源时保持 `missing`。外部 v1、workspace v2 与旧原生 descriptor envelope 可供用户明确选择，旧几何不影响业务 descriptor 的提取，也不导入旧树与 UUID 布局。无效原始数据保留并返回诊断。实际 descriptor 校验、源选择、草稿读取与重新打开属于业务插件；仅备份或列举不能代替恢复验收。旧源码意图和实际验证事实分别见 [.intent/state/STATE.md](../../.intent/state/STATE.md) 与 [.intent/logs/2026-10-08-native-grouping-provider.md](../../.intent/logs/2026-10-08-native-grouping-provider.md)。

## Native business registration

```ts
ctx.effect(() => ctx.rightSidebar.registerView(
  'resource-workbench',
  { multiple: true, keepMounted: true, title: () => localizedTitle },
))
```

`definition` 使用原生 `SidebarRightTabDefinition`，`id` 与 `kind` 由静态 `viewId` 提供，`prepared:true` 由本包固定；body/title renderer 仍由业务插件登记到 `rightbar.view` / `rightbar.title`。原生 tab metadata 包含 `{instanceId,viewId,restoreDescriptor?}`；原生 tab record 单独拥有 source、group 和 navigation。没有有效业务 metadata 的 occurrence 显示错误，不在 render 中生成身份或借用当前 Session。prepared 类型的唯一 Guide entry 仍保留原生 Guide。业务 keyed Guide entry 必须显式准备并通过原生事务打开，不能在 renderer 中生成业务实例。登记卸载不执行业务 close，不删除原生 occurrence 或草稿。

`targetForInstance(instanceId, groupId?)` reads the native committed projection and returns a live native target. A captured group restricts the lookup; ambiguous business identities reject. This method neither opens nor restores tabs and never infers transaction completion. `readFeatureMetadata` validates the saved feature envelope for business-owned cold restoration.

`native.beginSourceNavigation(sourceSessionId, options)` 返回原生 token，`token.open` 与 `token.commit` 返回实际 `opened/vetoed/stale` 结果。业务参与者提供同步且可回滚的 publication；冷恢复通过 `native.registerContentRestorer` 读取本包 `readFeatureMetadata` 解包后的 descriptor。source、target、history、callbacks 和 cancellation 全部由原生 API 负责，本包没有第二份状态。
