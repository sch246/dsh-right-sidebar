/** Independent workspace grouping provider for the enabled native sidebar. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { WorkspaceSidebarGrouping } from './grouping.ts'

export { WorkspaceSidebarGrouping, WorkspaceGroupingError } from './grouping.ts'
export type { WorkspaceGroupingErrorCode } from './grouping.ts'

/** The provider can activate before the native sidebar selects its first layout group. */
export const inject = ['workspaces', 'sessions']

/**
 * Publish grouping without registering a panel, tree, native replacement or layout writer.
 * @param ctx - Client root with public Workspace and Session catalogs.
 */
export function apply(ctx: Context): void {
  const grouping = new WorkspaceSidebarGrouping(ctx.workspaces, ctx.sessions)
  const release = ctx.reflect.provide('sidebarRightGrouping', grouping)
  ctx.effect(() => () => { grouping.dispose(); void release() }, 'right-sidebar: workspace grouping')
}
