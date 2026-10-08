/** Factory declarations own business renderer lifetime while native layouts remain external. */
import { expect, it } from 'vitest'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'
import { registerFeatureFactory } from '../packages/dsh-right-sidebar/src/client/feature-factory.ts'

it('declares one root business factory and releases its body/title registrations on teardown', () => {
  const slots = new SlotCore()
  const release = registerFeatureFactory(slots)
  const body = () => null
  const title = () => null
  const releaseBody = slots.register({ name: 'rightbar.view', id: 'viewer' }, body)
  const releaseTitle = slots.register({ name: 'rightbar.title', id: 'viewer' }, title)
  expect(slots.factory('rightSidebar.feature')?.scope).toBe('root')
  expect(slots.entries('rightbar.view')).toHaveLength(1)
  expect(slots.entries('rightbar.title')).toHaveLength(1)
  expect(() => registerFeatureFactory(slots)).toThrow('already has a definition')
  release()
  expect(slots.factory('rightSidebar.feature')).toBeUndefined()
  expect(slots.entries('rightbar.view')).toEqual([])
  expect(slots.entries('rightbar.title')).toEqual([])
  releaseBody()
  releaseTitle()
  release()
  // The declaration can be installed again without retaining the former feature registrations.
  const again = registerFeatureFactory(slots)
  expect(slots.entries('rightbar.view')).toEqual([])
  again()
})
