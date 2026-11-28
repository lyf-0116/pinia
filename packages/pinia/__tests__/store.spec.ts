import { beforeEach, describe, it, expect, vi } from 'vitest'
import { createPinia, defineStore, setActivePinia } from '../src'
import { mount } from '@vue/test-utils'
import { defineComponent, getCurrentInstance, nextTick, ref, watch } from 'vue'
import { mockWarn } from './vitest-mock-warn'

describe('Store', () => {
  mockWarn()

  beforeEach(() => {
    setActivePinia(createPinia())
  })

  const useStore = defineStore('main', {
    state: () => ({
      a: true,
      nested: {
        foo: 'foo',
        a: { b: 'string' },
      },
    }),
  })

  it('reuses a store', () => {
    const useStore = defineStore('main', {})
    expect(useStore()).toBe(useStore())
  })

  it('works with id as first argument', () => {
    const useStore = defineStore('main', {
      state: () => ({
        a: true,
        nested: {
          foo: 'foo',
          a: { b: 'string' },
        },
      }),
    })
    expect(useStore()).toBe(useStore())
    const useStoreEmpty = defineStore('main', {})
    expect(useStoreEmpty()).toBe(useStoreEmpty())
  })

  it('sets the initial state', () => {
    const store = useStore()
    expect(store.$state).toEqual({
      a: true,
      nested: {
        foo: 'foo',
        a: { b: 'string' },
      },
    })
  })

  it('works without setting the active pinia', async () => {
    setActivePinia(undefined)
    const pinia = createPinia()
    const useStore = defineStore('main', {
      state: () => ({ n: 0 }),
    })
    const TestComponent = defineComponent({
      template: `<div>{{ store. n }}</div>`,
      setup() {
        const store = useStore()
        return { store }
      },
    })
    const w1 = mount(TestComponent, { global: { plugins: [pinia] } })
    const w2 = mount(TestComponent, { global: { plugins: [pinia] } })
    expect(w1.text()).toBe('0')
    expect(w2.text()).toBe('0')

    w1.vm.store.n++
    await w1.vm.$nextTick()
    expect(w1.text()).toBe('1')
    expect(w2.text()).toBe('1')
  })

  it('can be reset', () => {
    const store = useStore()
    store.$state.a = false
    const spy = vi.fn()
    store.$subscribe(spy, { flush: 'sync' })
    expect(spy).not.toHaveBeenCalled()
    store.$reset()
    expect(spy).toHaveBeenCalledTimes(1)
    store.$state.nested.foo = 'bar'
    expect(spy).toHaveBeenCalledTimes(2)
    expect(store.$state).toEqual({
      a: true,
      nested: {
        foo: 'bar',
        a: { b: 'string' },
      },
    })

    expect(store.nested.foo).toBe('bar')
  })

  it('can create an empty state if no state option is provided', () => {
    const store = defineStore('some', {})()

    expect(store.$state).toEqual({})
  })

  it('can hydrate the state', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const useStore = defineStore('main', {
      state: () => ({
        a: true,
        nested: {
          foo: 'foo',
          a: { b: 'string' },
        },
      }),
    })

    pinia.state.value.main = {
      a: false,
      nested: {
        foo: 'bar',
        a: { b: 'string 2' },
      },
    }

    const store = useStore()

    expect(store.$state).toEqual({
      a: false,
      nested: {
        foo: 'bar',
        a: { b: 'string 2' },
      },
    })
  })

  it('can replace its state', () => {
    const store = useStore()
    const spy = vi.fn()
    watch(() => store.a, spy, { flush: 'sync' })
    expect(store.a).toBe(true)

    expect(spy).toHaveBeenCalledTimes(0)
    // TODO: remove once plugin state achieve generics
    // @ts-expect-error
    store.$state = {
      a: false,
      nested: {
        foo: 'bar',
        a: {
          b: 'hey',
        },
      },
    }
    expect(spy).toHaveBeenCalledTimes(1)

    expect(store.$state).toEqual({
      a: false,
      nested: {
        foo: 'bar',
        a: { b: 'hey' },
      },
    })
  })

  it('do not share the state between same id store', () => {
    const store = useStore()
    const store2 = useStore(createPinia())
    expect(store.$state).not.toBe(store2.$state)
    store.$state.nested.a.b = 'hey'
    expect(store2.$state.nested.a.b).toBe('string')
  })

  it('should outlive components', async () => {
    const pinia = createPinia()
    const useStore = defineStore('main', {
      state: () => ({ n: 0 }),
    })

    const wrapper = mount(
      {
        setup() {
          const store = useStore()

          return { store }
        },

        template: `n: {{ store.n }}`,
      },
      {
        global: {
          plugins: [pinia],
        },
      }
    )

    expect(wrapper.html()).toBe('n: 0')

    const store = useStore(pinia)

    const spy = vi.fn()
    watch(() => store.n, spy)

    expect(spy).toHaveBeenCalledTimes(0)
    store.n++
    await nextTick()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(wrapper.html()).toBe('n: 1')

    wrapper.unmount()
    await nextTick()
    store.n++
    await nextTick()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('should not break getCurrentInstance', () => {
    let store: ReturnType<typeof useStore> | undefined

    let i1: any = {}
    let i2: any = {}
    const wrapper = mount(
      {
        setup() {
          i1 = getCurrentInstance()
          store = useStore()
          i2 = getCurrentInstance()

          return { store }
        },

        template: `a: {{ store.a }}`,
      },
      {
        global: {
          plugins: [createPinia()],
        },
      }
    )

    expect(i1 === i2).toBe(true)

    wrapper.unmount()
  })

  it('reuses stores from parent components', () => {
    let s1, s2
    const useStore = defineStore('one', {})
    const pinia = createPinia()

    const Child = defineComponent({
      setup() {
        s2 = useStore()
      },
      template: `child`,
    })

    mount(
      {
        setup() {
          s1 = useStore()
          return { s1 }
        },
        components: { Child },
        template: `<child/>`,
      },
      { global: { plugins: [pinia] } }
    )

    expect(s1).toBeDefined()
    expect(s1 === s2).toBe(true)
  })

  it('can share the same pinia in two completely different instances', async () => {
    const useStore = defineStore('one', { state: () => ({ n: 0 }) })
    const pinia = createPinia()

    const Comp = defineComponent({
      setup() {
        const store = useStore()
        return { store }
      },
      template: `{{ store.n }}`,
    })

    const One = mount(Comp, {
      global: {
        plugins: [pinia],
      },
    })

    const Two = mount(Comp, {
      global: {
        plugins: [pinia],
      },
    })

    const store = useStore(pinia)

    expect(One.text()).toBe('0')
    expect(Two.text()).toBe('0')

    store.n++
    await nextTick()

    expect(One.text()).toBe('1')
    expect(Two.text()).toBe('1')
  })

  it('can be disposed', () => {
    const pinia = createPinia()
    const useStore = defineStore('main', { state: () => ({ n: 0 }) })

    const store = useStore(pinia)
    const spy = vi.fn()

    store.$subscribe(spy, { flush: 'sync' })
    pinia.state.value.main.n++
    expect(spy).toHaveBeenCalledTimes(1)

    expect(useStore()).toBe(store)
    store.$dispose()
    // the state is removed with the store
    expect(pinia.state.value.main).toBeUndefined()

    const newStore = useStore(pinia)
    expect(newStore).not.toBe(store)
    // the new store starts with a fresh state
    expect(newStore.n).toBe(0)

    newStore.n++
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('keeps the state of a newer store when disposing an old one', () => {
    const pinia = createPinia()
    const useStore = defineStore('main', { state: () => ({ n: 0 }) })

    const store = useStore(pinia)
    store.$dispose()
    const newStore = useStore(pinia)
    newStore.n = 10

    store.$dispose()

    expect('PINIA_R1008').toHaveBeenWarnedTimes(1)
    // the state of the new store is preserved even though the old store
    // still removes the id from the registry (see PINIA_R1008)
    expect(pinia.state.value.main.n).toBe(10)
  })

  it('ignores $patch after being disposed', () => {
    const pinia = createPinia()
    const useStore = defineStore('main', { state: () => ({ n: 0 }) })

    const store = useStore(pinia)
    store.$dispose()

    store.$patch({ n: 10 })
    store.$patch((state) => {
      state.n = 10
    })

    expect('PINIA_R1009').toHaveBeenWarnedTimes(2)
    // no state is recreated by the patch
    expect(pinia.state.value.main).toBeUndefined()
  })

  it('throws when calling an action after being disposed', () => {
    const pinia = createPinia()
    const useStore = defineStore('main', {
      state: () => ({ n: 0 }),
      actions: {
        increment() {
          this.n++
        },
      },
    })

    const store = useStore(pinia)
    store.$dispose()

    expect(() => store.increment()).toThrowError(/has been disposed/)
    expect(pinia.state.value.main).toBeUndefined()
  })

  it('routes in-flight actions to onError when disposed', async () => {
    const pinia = createPinia()
    let resolveAction!: (value: number) => void
    const useStore = defineStore('main', {
      state: () => ({ n: 0 }),
      actions: {
        async fetchN() {
          this.n = await new Promise<number>((resolve) => {
            resolveAction = resolve
          })
          return this.n
        },
      },
    })

    const store = useStore(pinia)
    const after = vi.fn()
    const onError = vi.fn()
    store.$onAction(({ after: a, onError: e }) => {
      a(after)
      e(onError)
    })

    const promise = store.fetchN()
    store.$dispose()
    resolveAction(10)

    await expect(promise).rejects.toThrowError(/was disposed/)
    expect(after).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledTimes(1)
    // the resolved value never reaches a new store with the same id
    const newStore = useStore(pinia)
    expect(newStore.n).toBe(0)
  })

  it('setup stores start fresh and route in-flight actions to onError when disposed', async () => {
    const pinia = createPinia()
    let resolveAction!: (value: number) => void
    const useStore = defineStore('main', () => {
      const n = ref(0)
      async function fetchN() {
        n.value = await new Promise<number>((resolve) => {
          resolveAction = resolve
        })
      }
      return { n, fetchN }
    })

    const store = useStore(pinia)
    store.n = 5
    const after = vi.fn()
    const onError = vi.fn()
    store.$onAction(({ after: a, onError: e }) => {
      a(after)
      e(onError)
    })

    const promise = store.fetchN()
    store.$dispose()
    resolveAction(10)

    await expect(promise).rejects.toThrowError(/was disposed/)
    expect(after).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledTimes(1)

    // a new store with the same id starts with default values
    const newStore = useStore(pinia)
    expect(newStore.n).toBe(0)
  })

  it('warns when disposing a store that was replaced by a newer one', () => {
    const pinia = createPinia()
    const useStore = defineStore('main', { state: () => ({ n: 0 }) })

    const store = useStore(pinia)
    store.$dispose()
    useStore(pinia)
    store.$dispose()

    expect('PINIA_R1008').toHaveBeenWarnedTimes(1)
  })

  it('does not warn when disposed twice without a newer store', () => {
    const pinia = createPinia()
    const useStore = defineStore('main', { state: () => ({ n: 0 }) })

    const store = useStore(pinia)
    store.$dispose()
    store.$dispose()

    expect('PINIA_R1008').not.toHaveBeenWarned()
  })

  const warnTextCheckPlainObject = (storeId: string) =>
    `The "state" must be a plain object. Found in store "${storeId}".`

  it('warns when state is created with a class constructor', () => {
    class MyState {}

    const useMyStore = defineStore('store', { state: () => new MyState() })
    useMyStore()
    expect(warnTextCheckPlainObject('store')).toHaveBeenWarned()
  })

  it('only warns about constructors when store is initially created', () => {
    class MyState {}
    const useMyStore = defineStore('arrowInit', { state: () => new MyState() })
    useMyStore()
    expect(warnTextCheckPlainObject('arrowInit')).toHaveBeenWarnedTimes(1)
  })

  it('does not warn when state is created with a plain object', () => {
    const useMyStore = defineStore('poInit', {
      state: () => ({ someValue: undefined }),
    })
    useMyStore()
    expect(warnTextCheckPlainObject('poInit')).toHaveBeenWarnedTimes(0)
  })

  it('warns when state name conflicts with getters name (with id as first argument)', () => {
    const useStore = defineStore('main', {
      state: () => ({ anyName: 0 }),
      getters: { anyName: (state) => state.anyName },
    })
    useStore()

    expect(
      `A getter cannot have the same name as another state property. Found "anyName" in store "main".`
    ).toHaveBeenWarnedTimes(1)
  })
})
