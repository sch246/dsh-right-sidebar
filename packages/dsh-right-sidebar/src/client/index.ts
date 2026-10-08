/** Independent workspace grouping provider for the enabled native sidebar. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { WorkspaceSidebarGrouping } from './grouping.ts'
import { registerFeatureFactory } from './feature-factory.ts'
import { NativeSidebarFeatures } from './native-features.tsx'

export { WorkspaceSidebarGrouping, WorkspaceGroupingError } from './grouping.ts'
export type { WorkspaceGroupingErrorCode } from './grouping.ts'
export { readLegacyFeatureRecovery } from './legacy-recovery.ts'
export { readFeatureMetadata } from './native-features.tsx'
export type { LegacyFeatureLocation, LegacyFeatureRecoveryEntry, LegacyFeatureRecoveryIssue, LegacyFeatureRecoveryScan } from './legacy-recovery.ts'
export type { RightbarViewOwnerProps, RightSidebarFeatures, RightSidebarFeatureMetadata, RightSidebarViewDefinition } from './contract.ts'

/** The provider can activate before the native sidebar selects its first layout group. */
export const inject = ['workspaces', 'sessions', 'slots']

/**
 * Publish grouping and business renderer slots without a panel or layout writer.
 * @param ctx - Client root with public Workspace and Session catalogs.
 */
export function apply(ctx: Context): void {
  const grouping = new WorkspaceSidebarGrouping(ctx.workspaces, ctx.sessions)
  const release = ctx.reflect.provide('sidebarRightGrouping', grouping)
  ctx.effect(() => () => { grouping.dispose(); void release() }, 'right-sidebar: workspace grouping')
  ctx.effect(() => registerFeatureFactory(ctx.slots), 'right-sidebar: business renderer factory')
  ctx.inject(['sidebarRight', 'sidebarRightTabs'], scope => {
    const features = new NativeSidebarFeatures(scope)
    const releaseFeatures = scope.reflect.provide('rightSidebar', features)
    scope.effect(() => () => { void releaseFeatures() }, 'right-sidebar: native feature registrations')
  })
}
