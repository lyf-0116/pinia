import { describe, it, expect, vi } from 'vitest'
import { effect, reactive, shallowRef } from 'vue'
import { mergeState } from '../src/merge'

describe('mergeState', () => {
  it('merges plain objects recursively in patch mode and keeps missing keys', () => {
    const target = { a: 1, nested: { x: 1, y: 2 } }

    const result = mergeState(target, { a: 2, nested: { y: 3 } }, 'patch')

    expect(result).toBe(target)
    expect(target).toEqual({ a: 2, nested: { x: 1, y: 3 } })
  })

  it('removes source-absent keys at every object level in snapshot mode', () => {
    const target = { a: 1, b: 2, nested: { x: 1, y: 2 } }

    mergeState(target, { a: 9, nested: { x: 10 } }, { mode: 'snapshot' })

    expect(target).toEqual({ a: 9, nested: { x: 10 } })
  })

  it('replaces arrays, Set and Map contents wholesale', () => {
    const target = reactive({
      list: ['a', 'b'],
      set: new Set([1, 2]),
      map: new Map([['a', 1]]),
    })

    mergeState(
      target,
      {
        list: ['x'],
        set: new Set([3]),
        map: new Map([['b', 2]]),
      },
      'patch'
    )

    expect([...target.list]).toEqual(['x'])
    expect([...target.set]).toEqual([3])
    expect([...target.map.entries()]).toEqual([['b', 2]])
  })

  it('replaces a top-level collection in snapshot hydration shape', () => {
    const set = reactive(new Set(['default']))

    mergeState(set, new Set(['server']), 'snapshot')

    expect([...set]).toEqual(['server'])
  })

  it('writes through a ref holder and triggers a shallow ref after nested merge', () => {
    const counter = shallowRef({ count: 0 })
    const target = reactive({ counter })
    const spy = vi.fn(() => target.counter.count)
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)

    mergeState(target, { counter: { count: 1 } }, 'patch')

    expect(counter.value.count).toBe(1)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('only visits keys existing on the target with onlyExistingKeys (HMR)', () => {
    const target = { kept: 'new', addedByNew: 'new' }
    const source = { kept: 'old', removedInNew: 'old', runtimeAdded: 'old' }

    mergeState(target, source, { onlyExistingKeys: true })

    expect(target).toEqual({ kept: 'old', addedByNew: 'new' })
  })
})
