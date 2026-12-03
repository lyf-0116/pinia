import { beforeEach, describe, it, expect, vi } from 'vitest'
import { createPinia, defineStore, setActivePinia } from '../src'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

describe('Subscriptions', () => {
  const useStore = () => {
    // create a new store
    setActivePinia(createPinia())
    return defineStore('main', {
      state: () => ({
        user: 'Eduardo',
      }),
      actions: {
        direct(name: string) {
          this.user = name
        },
        patchObject(user: string) {
          this.$patch({ user })
        },
        patchFn(name: string) {
          this.$patch((state) => {
            state.user = name
          })
        },
        async asyncUpperName() {
          return this.user.toUpperCase()
        },
        upperName() {
          return this.user.toUpperCase()
        },
        throws(e: any) {
          throw e
        },
        async rejects(e: any) {
          throw e
        },
      },
    })()
  }

  let store: ReturnType<typeof useStore>
  beforeEach(() => {
    store = useStore()
  })

  it('fires callback when action is called', () => {
    const spy = vi.fn()
    store.$onAction(spy)
    store.direct('Cleiton')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'direct',
        args: ['Cleiton'],
        store,
      })
    )
  })

  it('removes the callback when unsubscribe is called', () => {
    const spy = vi.fn()
    const unsubscribe = store.$onAction(spy)
    unsubscribe()
    store.direct('Cleiton')
    expect(spy).not.toHaveBeenCalled()
  })

  it('can register multiple onAction', async () => {
    const spy1 = vi.fn()
    const spy2 = vi.fn()
    store.$onAction(({ after }) => {
      after(spy1)
    })
    store.$onAction(({ after }) => {
      after(spy2)
    })

    await expect(store.asyncUpperName()).resolves.toBe('EDUARDO')
    expect(spy2).toHaveBeenCalledTimes(1)
    expect(spy1).toHaveBeenCalledTimes(1)
  })

  it('calls after with the returned value', async () => {
    const spy = vi.fn()
    // Cannot destructure because of https://github.com/microsoft/TypeScript/issues/38020
    store.$onAction((context) => {
      if (context.name === 'upperName') {
        context.after((ret) => {
          // @ts-expect-error
          ret * 2
          ret.toUpperCase()
        })
      }
      context.after(spy)
    })
    expect(store.upperName()).toBe('EDUARDO')
    await nextTick()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('EDUARDO')
  })

  it('calls after with the resolved value', async () => {
    const spy = vi.fn()
    store.$onAction(({ after }) => {
      after(spy)
    })
    await expect(store.asyncUpperName()).resolves.toBe('EDUARDO')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('EDUARDO')
  })

  it('calls onError when it throws', () => {
    const spy = vi.fn()
    store.$onAction(({ onError }) => {
      onError(spy)
    })
    expect(() => store.throws('fail')).toThrow()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('fail')
  })

  it('calls onError when it rejects', async () => {
    const spy = vi.fn()
    expect.assertions(3)
    store.$onAction(({ onError }) => {
      onError(spy)
    })
    await expect(store.rejects('fail')).rejects.toBe('fail')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('fail')
  })

  it('listeners are not affected when unsubscribe is called multiple times', () => {
    const func1 = vi.fn()
    const func2 = vi.fn()
    const unsubscribe1 = store.$onAction(func1)
    store.$onAction(func2)
    unsubscribe1()
    unsubscribe1()
    store.direct('Cleiton')
    expect(func1).not.toHaveBeenCalled()
    expect(func2).toHaveBeenCalledTimes(1)
  })

  it('can listen to setup actions within other actions thanks to `action`', () => {
    const store = defineStore('id', ({ action }) => {
      const a1 = action(() => 1)
      const a2 = action(() => a1() * 2)
      return { a1, a2 }
    })()
    const spy = vi.fn()
    store.$onAction(spy)
    store.a1()
    expect(spy).toHaveBeenCalledTimes(1)

    store.a2()
    expect(spy).toHaveBeenCalledTimes(3)
    expect(spy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ name: 'a2' })
    )
    expect(spy).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ name: 'a1' })
    )
  })

  it('reports before and after values once for each nested a2 and a1 action', () => {
    const events: Array<{
      phase: 'before' | 'after'
      name: string
      value?: unknown
    }> = []
    const store = defineStore('nested-before-after', ({ action }) => {
      const a1 = action(() => 1)
      const a2 = action(() => a1() * 2)
      return { a1, a2 }
    })()

    store.$onAction(({ name, after }) => {
      events.push({ phase: 'before', name })
      after((value) => {
        events.push({ phase: 'after', name, value })
      })
    })

    expect(store.a2()).toBe(2)

    expect(events).toEqual([
      { phase: 'before', name: 'a2' },
      { phase: 'before', name: 'a1' },
      { phase: 'after', name: 'a1', value: 1 },
      { phase: 'after', name: 'a2', value: 2 },
    ])
    expect(events.filter((event) => event.phase === 'before')).toHaveLength(2)
    expect(events.filter((event) => event.phase === 'after')).toHaveLength(2)
  })

  it('reports onError only once when a nested sync action throws', () => {
    const onErrorSpy = vi.fn()
    const innerError = new Error('inner failure')
    const store = defineStore('nested-sync-throw', ({ action }) => {
      const a1 = action(() => {
        throw innerError
      })
      const a2 = action(() => a1())
      return { a1, a2 }
    })()

    store.$onAction(({ onError }) => {
      onError(onErrorSpy)
    })

    let thrown: unknown
    try {
      store.a2()
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBe(innerError)
    expect(onErrorSpy).toHaveBeenCalledTimes(1)
    expect(onErrorSpy).toHaveBeenCalledWith(innerError)
  })

  it('reports onError only once when a nested async action rejects', async () => {
    const onErrorSpy = vi.fn()
    const innerError = new Error('async inner failure')
    const store = defineStore('nested-async-throw', ({ action }) => {
      const a1 = action(async () => {
        throw innerError
      })
      const a2 = action(async () => await a1())
      return { a1, a2 }
    })()

    store.$onAction(({ onError }) => {
      onError(onErrorSpy)
    })

    await expect(store.a2()).rejects.toBe(innerError)
    expect(onErrorSpy).toHaveBeenCalledTimes(1)
    expect(onErrorSpy).toHaveBeenCalledWith(innerError)
  })

  it('does not turn an after callback throwing into an action failure', async () => {
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {})
    const onErrorSpy = vi.fn()
    const afterError = new Error('after callback failure')
    const store = defineStore('after-callback-throw', {
      actions: {
        syncValue() {
          return 'sync-ok'
        },
        async asyncValue() {
          return 'async-ok'
        },
      },
    })()

    try {
      store.$onAction(({ name, after, onError }) => {
        if (name === 'syncValue' || name === 'asyncValue') {
          after(() => {
            throw afterError
          })
        }
        onError(onErrorSpy)
      })

      expect(store.syncValue()).toBe('sync-ok')
      await expect(store.asyncValue()).resolves.toBe('async-ok')
      expect(onErrorSpy).not.toHaveBeenCalled()
      expect(consoleErrorSpy).toHaveBeenCalledWith(afterError)
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('contains exceptions thrown by onError callbacks without masking the action error', async () => {
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {})
    const originalError = new Error('action failed')
    const callbackError = new Error('onError callback failed')
    const store = defineStore('onerror-callback-throw', {
      actions: {
        syncFail() {
          throw originalError
        },
        async asyncFail() {
          return Promise.reject(originalError)
        },
      },
    })()

    try {
      store.$onAction(({ onError }) => {
        onError(() => {
          throw callbackError
        })
      })

      let thrown: unknown
      try {
        store.syncFail()
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBe(originalError)
      await expect(store.asyncFail()).rejects.toBe(originalError)
      expect(consoleErrorSpy).toHaveBeenCalledWith(callbackError)
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('snapshots action listeners so self-unsubscription does not skip later listeners', () => {
    const calls: number[] = []
    let unsubscribeFirst: () => void = () => {}
    const store = useStore()

    unsubscribeFirst = store.$onAction(() => {
      calls.push(1)
      unsubscribeFirst()
    })
    store.$onAction(() => calls.push(2))
    store.$onAction(() => calls.push(3))

    store.direct('first')
    expect(calls).toEqual([1, 2, 3])

    store.direct('second')
    expect(calls).toEqual([1, 2, 3, 2, 3])
  })

  it('isolates a throwing action listener so later listeners still run', () => {
    const secondListener = vi.fn()
    const store = useStore()

    store.$onAction(() => {
      throw new Error('before listener boom')
    })
    store.$onAction(secondListener)

    expect(() => store.direct('Cleiton')).toThrow('before listener boom')
    expect(secondListener).toHaveBeenCalledTimes(1)
  })

  describe('multiple store instances', () => {
    const useStore = defineStore('main', {
      state: () => ({
        name: 'Eduardo',
      }),

      actions: {
        changeName(name: string) {
          this.name = name
        },
      },
    })

    it('triggers subscribe only once', async () => {
      setActivePinia(createPinia())
      const s1 = useStore()
      const s2 = useStore()

      expect(s2).toBe(s1)

      const spy1 = vi.fn()
      const spy2 = vi.fn()

      s1.$onAction(spy1)
      s2.$onAction(spy2)

      expect(spy1).toHaveBeenCalledTimes(0)
      expect(spy2).toHaveBeenCalledTimes(0)

      s1.changeName('Edu')

      expect(spy1).toHaveBeenCalledTimes(1)
      expect(spy2).toHaveBeenCalledTimes(1)
    })

    it('removes on unmount', async () => {
      const pinia = createPinia()
      const spy1 = vi.fn()
      const spy2 = vi.fn()

      const wrapper = mount(
        {
          setup() {
            const s1 = useStore()
            s1.$onAction(spy1)
          },
          template: `<p/>`,
        },
        { global: { plugins: [pinia] } }
      )

      const s1 = useStore()
      const s2 = useStore()

      s2.$onAction(spy2)

      expect(spy1).toHaveBeenCalledTimes(0)
      expect(spy2).toHaveBeenCalledTimes(0)

      s1.changeName('Cleiton')

      expect(spy2).toHaveBeenCalledTimes(1)
      expect(spy1).toHaveBeenCalledTimes(1)

      s1.changeName('other')
      expect(spy1).toHaveBeenCalledTimes(2)
      expect(spy2).toHaveBeenCalledTimes(2)

      wrapper.unmount()
      await nextTick()

      s1.changeName('again')
      expect(spy1).toHaveBeenCalledTimes(2)
      expect(spy2).toHaveBeenCalledTimes(3)
    })
  })
})
