/** Root business renderers used by native tab body and title occurrences. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { FactoryComponentPropsOf } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from './contract.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotFactoryMap {
    /** One business renderer occurrence; native docking supplies its feature metadata. */
    'rightSidebar.feature': {
      scope: 'root'
      props: {
        readonly instanceId: string
        readonly viewId: string
        readonly title: boolean
        readonly fallbackTitle: string
      }
      children: {
        'rightbar.view': { kind: 'list'; scope: 'root' }
        'rightbar.title': { kind: 'list'; scope: 'root' }
      }
    }
  }
}

/**
 * Dispatch one native occurrence to its feature's root business renderer.
 * @param props - native metadata and framework-authorized business slots.
 * @returns the business body or title, without adding a layout container.
 */
export function FeatureRenderer(props: FactoryComponentPropsOf<'rightSidebar.feature'>) {
  const owner = { instanceId: props.instanceId }
  return props.title
    ? props.renderSlot('rightbar.title', owner, { only: props.viewId, fallback: props.fallbackTitle })
    : props.renderSlot('rightbar.view', owner, { only: props.viewId, fallback: null })
}

/**
 * Declare the business slots once for every native feature occurrence.
 * @param slots - root slot registry; its effect owns the declaration and renderer.
 * @returns the registration disposer.
 */
export function registerFeatureFactory(slots: Pick<Context['slots'], 'registerFactory'>): () => void {
  return slots.registerFactory({
    name: 'rightSidebar.feature',
    scope: 'root',
    children: {
      'rightbar.view': { kind: 'list', scope: 'root' },
      'rightbar.title': { kind: 'list', scope: 'root' },
    },
  }, FeatureRenderer)
}
