/** Static native kind and content slots over the business renderer Factory. */
import type { Context } from '@deepseek-ai/cordis'
import type { PropsRenderFactories, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SidebarRightContentCheckpoint, SidebarRightLayoutGroupId, SidebarRightTarget } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { RightSidebarFeatures, RightSidebarFeatureMetadata, RightSidebarViewDefinition } from './contract.ts'
import type {} from './feature-factory.ts'

/**
 * Validate feature metadata read from a durable native occurrence.
 * @param metadata - native-owned saved JSON, with no borrowed Session or feature identity.
 * @param viewId - registered native kind receiving this occurrence.
 * @returns exact business identity and descriptor.
 */
export function readFeatureMetadata(metadata: SidebarRightContentCheckpoint['metadata'] | undefined, viewId: string): RightSidebarFeatureMetadata {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)
    || typeof metadata.instanceId !== 'string' || metadata.instanceId === ''
    || metadata.viewId !== viewId) {
    throw new Error(`rightSidebar: native kind "${viewId}" has invalid feature metadata`)
  }
  return { instanceId: metadata.instanceId, viewId,
    ...(metadata.restoreDescriptor === undefined ? {} : { restoreDescriptor: metadata.restoreDescriptor }) }
}

/**
 * Render the exact committed feature through its root business Factory.
 * @param props - framework-bound native tab reader and Factory renderer.
 * @returns business content; native docking owns the surrounding seat.
 */
export function NativeFeatureBody({ useTabInfo, renderFactorySlot }: PropsRuntime<'sidebar.right.pane.tab'> & PropsRenderFactories) {
  const { tab } = useTabInfo()
  const metadata = readFeatureMetadata(tab.metadata, tab.kind)
  return renderFactorySlot('rightSidebar.feature', { ...metadata, title: false, fallbackTitle: tab.title })
}

/**
 * Render the business title under the native tab-title marker.
 * @param props - framework-bound native tab reader and Factory renderer.
 * @returns business title, with the saved native title as fallback.
 */
export function NativeFeatureTitle({ useTabInfo, renderFactorySlot }: PropsRuntime<'sidebar.right.pane.tab.title'> & PropsRenderFactories) {
  const { tab } = useTabInfo()
  const metadata = readFeatureMetadata(tab.metadata, tab.kind)
  return <span data-sidebar-right-tab-title>{renderFactorySlot('rightSidebar.feature', {
    ...metadata, title: true, fallbackTitle: tab.title,
  })}</span>
}

/** Native registries own routing and rendering; this face keeps no occurrence inventory. */
export class NativeSidebarFeatures implements RightSidebarFeatures {
  /** @param ctx - registration scope with the enabled native registry and slot renderer. */
  constructor(private readonly ctx: Pick<Context, 'sidebarRight' | 'sidebarRightTabs' | 'slots' | 'effect'>) {}

  /** Sole native owner; see RightSidebarFeatures. */
  get native() { return this.ctx.sidebarRight }

  /** Capture committed native identity; see RightSidebarFeatures. */
  targetForInstance(instanceId: string, groupId?: SidebarRightLayoutGroupId): SidebarRightTarget | undefined {
    const matches = this.ctx.sidebarRight.openTabs.getSnapshot().filter(tab => {
      const metadata = tab.metadata
      return (groupId === undefined || tab.groupId === groupId)
        && typeof metadata === 'object' && metadata !== null && !Array.isArray(metadata)
        && metadata.instanceId === instanceId && metadata.viewId === tab.kind
    })
    if (matches.length > 1) throw new Error(`rightSidebar: business instance "${instanceId}" belongs to multiple native records`)
    const tab = matches[0]
    return tab?.groupId === undefined ? undefined : this.ctx.sidebarRight.targetForTab(tab.groupId, tab.tabId)
  }

  /** Register static routing and content adapters; see RightSidebarFeatures. */
  registerView(viewId: string, definition: RightSidebarViewDefinition): () => void {
    return this.ctx.effect(() => {
      const releases: (() => void)[] = []
      const release = (): void => { for (const dispose of releases.splice(0).reverse()) dispose() }
      try {
        releases.push(this.ctx.sidebarRightTabs.register({ ...definition, id: viewId, kind: viewId, prepared: true }))
        releases.push(this.ctx.slots.inject('sidebar.right.pane.tab', () => this.ctx.slots.register(
          { name: 'sidebar.right.pane.tab', key: viewId }, NativeFeatureBody,
        )))
        releases.push(this.ctx.slots.inject('sidebar.right.pane.tab.title', () => this.ctx.slots.register(
          { name: 'sidebar.right.pane.tab.title', key: viewId }, NativeFeatureTitle,
        )))
      } catch (error) {
        release()
        throw error
      }
      return release
    }, `right-sidebar: native view ${viewId}`)
  }
}
