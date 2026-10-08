# dsh-right-sidebar

DeepSeek Harness 原生右侧栏的工作区分组与功能增强包。原生 `ui-sidebar-right` 保持启用，并拥有唯一布局树、标签排序、选择、导航历史、occurrence 与持久化；本包不创建另一套侧栏。

当前 `0.2.0` browser entry 提供独立 `sidebarRightGrouping`、业务 renderer Factory、原生 kind/body/title 登记与只读旧 descriptor 恢复枚举。它通过公开 Workspace registry 和 Session catalog 解析归属，等待必要基线；child 沿 `SessionSummary.parentId` 查找最近注册祖先，原始 child 仍是业务来源。未知来源、缺失祖先、祖先环、冲突归属和注册表失败均报错。只有确认已知且无工作区的 root Session 返回 `none`，不按 path/cwd 推测。

`ctx.rightSidebar.registerView(viewId, definition)` 将 root 业务 renderer 接到原生 kind 与 keyed body/title seats；卸载只释放登记，保留原生标签与草稿。`ctx.rightSidebar.native` 是同一个启用的原生公开服务，消费者直接等待其事务结果并提供同步 `apply/rollback`。业务类型强制 `prepared:true`，Guide 通过显式业务准备动作打开，不能自动生成没有 metadata 的实例。旧 `legacy-index.ts`、runtime、panel、第二布局树和 Host patch 已删除，历史源码可从 Git 与意图归档查阅。旧 `0.1.x` 消费者必须适配，不能把旧 tree API 当作 `0.2.0` 的支持范围。

意图与操作地图见 [.intent/state/STATE.md](.intent/state/STATE.md)，独立包说明见 [packages/dsh-right-sidebar/README.md](packages/dsh-right-sidebar/README.md)。原始 browser 布局和 feature drafts 保留；`readLegacyFeatureRecovery(storage)` 只读列出可选择的业务 descriptor 与源归属，不自动合并、覆盖或导入旧复杂树、UUID 布局。缺失源归属必须明确选择目标 Session 后才可由业务插件重新打开，不能借用当前 Session。

## Workspace operations

先安装仓库本地工具，再选择已准备公开声明的 Harness checkout。`DSH_CHECKOUT` 只用于构建依赖，不由本包修改。

```bash
pnpm install --ignore-scripts
DSH_CHECKOUT=/absolute/harness pnpm typecheck
DSH_CHECKOUT=/absolute/harness pnpm test
DSH_CHECKOUT=/absolute/harness pnpm build
```

```bash
DSH_CHECKOUT=/absolute/harness DSH_HOME=/absolute/private-home DSH_PROFILE=web bash scripts/setup.sh --check
DSH_CHECKOUT=/absolute/harness DSH_HOME=/absolute/private-home DSH_PROFILE=web bash scripts/setup.sh --install
DSH_CHECKOUT=/absolute/harness DSH_HOME=/absolute/private-home DSH_PROFILE=web bash scripts/uninstall.sh --check
DSH_CHECKOUT=/absolute/harness DSH_HOME=/absolute/private-home DSH_PROFILE=web bash scripts/uninstall.sh --remove
```

安装/移除只调用所选 checkout 的正常 `dsh plugin` 事务；不应用或回撤 Host 源码补丁，不改原生 provider，不重启服务，也不删除浏览器存储或草稿。默认模式只检查。事务后检查 profile dependency、lockfile、resolved module、effective config 和 Bundle；CLI 成功不能代替真实浏览器验收。
