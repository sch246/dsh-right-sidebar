/** Business renderer identities; native sidebar owns every layout and occurrence. */
import type { ISidebarRightClient, SidebarRightContentCheckpoint, SidebarRightLayoutGroupId, SidebarRightTarget, SidebarRightTabDefinition } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

/** Feature-owned JSON persisted inside a native tab, without layout or source fields. */
export type RightSidebarFeatureMetadata = {
  readonly instanceId: string
  readonly viewId: string
  readonly restoreDescriptor?: SidebarRightContentCheckpoint['metadata']
}

/** Static native type options; the business view id supplies kind and implementation id. */
export type RightSidebarViewDefinition = Omit<SidebarRightTabDefinition, 'id' | 'kind' | 'prepared'>

/** Native feature registration; the native sidebar retains every occurrence and layout. */
export interface RightSidebarFeatures {
  /** Sole native transaction, history, restoration and occurrence owner. */
  readonly native: ISidebarRightClient
  /**
   * Register native routing and body/title adapters for a root business renderer.
   * @param viewId - static business renderer and native kind identity.
   * @param definition - native routing, title and retention options.
   * @returns disposer; unloading never removes native tabs or business drafts.
   */
  registerView(viewId: string, definition: RightSidebarViewDefinition): () => void
  /**
   * Capture a feature's committed native occurrence without a second identity inventory.
   * @param instanceId - business identity stored in native metadata.
   * @param groupId - captured native group when a command is restricted to that group.
   * @returns live native target, or absence; ambiguous feature identities reject.
   */
  targetForInstance(instanceId: string, groupId?: SidebarRightLayoutGroupId): SidebarRightTarget | undefined
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Thin business registration face over the enabled native sidebar. */
    rightSidebar: RightSidebarFeatures
  }
}

/** Props passed to a feature-owned root renderer. */
export interface RightbarViewOwnerProps {
  /** Feature identity used to resolve business state, independent of native tab identity. */
  readonly instanceId: string
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Optional feature title, dispatched by the static business view id. */
    'rightbar.title': { kind: 'list'; scope: 'root'; owner: RightbarViewOwnerProps }
    /** Feature body; the native tab adapter selects its static business view id. */
    'rightbar.view': { kind: 'list'; scope: 'root'; owner: RightbarViewOwnerProps }
  }
}
