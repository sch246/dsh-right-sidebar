# @dsh-external/dsh-right-sidebar

`0.2.0` 为启用的 DeepSeek Harness 原生侧栏提供工作区分组。原生 provider 是唯一布局、排序、选择、导航历史和 occurrence owner；本包不注册 `details`、全局控件或另一套布局。

当前 browser entry 仅发布 `ctx.sidebarRightGrouping`。完整功能注册与 native slot adapter 待原生 workspace 模式接线；此阶段不宣称兼容旧 `0.1.x` tree API。旧源码和 Host 补丁暂留作删除前证据，当前 bundle 不加载旧入口，包也不分发补丁。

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

旧布局树与 UUID 不自动导入；feature descriptor/draft 的显式重新打开由后续功能恢复接口负责。旧源码意图和实际验证事实分别见 [.intent/state/STATE.md](../../.intent/state/STATE.md) 与 [.intent/logs/2026-10-08-native-grouping-provider.md](../../.intent/logs/2026-10-08-native-grouping-provider.md)。
