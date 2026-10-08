/** Native registration disposal and durable identity rejection through maintained registries. */
import { expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { SidebarRightTabRegistry } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { NativeSidebarFeatures, readFeatureMetadata } from '../packages/dsh-right-sidebar/src/client/native-features.tsx'

it('removes only native routing and keyed adapters on unregister, then supports registration again', async () => {
  const ctx = new Context()
  const slots = new SlotRegistry(ctx)
  const sidebarRightTabs = new SidebarRightTabRegistry(ctx)
  const releaseSeats = slots.register({ name: 'root', children: {
    'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
    'sidebar.right.pane.tab.title': { kind: 'keyed', scope: 'session' },
  } }, () => null)
  const features = new NativeSidebarFeatures({ slots, sidebarRightTabs, effect: ctx.effect.bind(ctx) })
  const release = features.registerView('viewer', { multiple: true, keepMounted: true, title: () => 'Viewer' })
  expect(sidebarRightTabs.get('viewer')?.keepMounted).toBe(true)
  expect(slots.entries('sidebar.right.pane.tab').map(entry => entry.options.key)).toEqual(['viewer'])
  expect(slots.entries('sidebar.right.pane.tab.title')).toHaveLength(1)
  expect(() => features.registerView('viewer', { title: () => 'Duplicate' })).toThrow('already registered')
  await release()
  expect(sidebarRightTabs.get('viewer')).toBeUndefined()
  expect(slots.entries('sidebar.right.pane.tab')).toEqual([])
  expect(slots.entries('sidebar.right.pane.tab.title')).toEqual([])
  const again = features.registerView('viewer', { title: () => 'Viewer' })
  await again()
  await releaseSeats()
})

it('rejects missing or mismatched saved feature identity rather than assigning the selected view', () => {
  const descriptor = { ref: { sessionId: 'child', resourceId: '/draft' } }
  expect(readFeatureMetadata({ instanceId: 'draft', viewId: 'viewer', restoreDescriptor: descriptor }, 'viewer'))
    .toEqual({ instanceId: 'draft', viewId: 'viewer', restoreDescriptor: descriptor })
  expect(() => readFeatureMetadata(undefined, 'viewer')).toThrow('invalid feature metadata')
  expect(() => readFeatureMetadata({ instanceId: 'draft', viewId: 'manager' }, 'viewer')).toThrow('invalid feature metadata')
})
