import { Journal } from './journal.ts'
import { applyInsets, ContainerBridge, Leaderboards, watchToy } from './toy.ts'
import type { Toy } from './toy.ts'

export class ToyRuntime extends EventTarget {
  journal: Journal
  board = new Leaderboards()
  container?: ContainerBridge
  private detach?: () => void
  private close: () => void
  private notify = () => this.dispatchEvent(new Event('change'))

  constructor(saveLocal: () => void, localOnly=false) {
    super()
    this.journal = new Journal(undefined,localOnly)
    this.close = saveLocal
  }

  start(inHost = true) {
    if (this.detach) return
    this.detach = inHost ? watchToy(api => this.attach(api)) : () => {}
    window.addEventListener('pagehide', this.close)
    window.addEventListener('online', this.sync)
  }

  private attach(api: Toy) {
    this.container?.dispose()
    this.container = new ContainerBridge(api, next => {
      applyInsets(next)
      this.notify()
    })
    this.journal.connect(api)
    this.board = new Leaderboards(api)
    void this.container.init(this.close).then(this.notify)
    void this.sync()
    this.notify()
  }

  sync = async () => {
    const result = await this.journal.sync()
    this.notify()
    return result
  }

  dispose() {
    this.detach?.()
    this.detach = undefined
    this.container?.dispose()
    window.removeEventListener('pagehide', this.close)
    window.removeEventListener('online', this.sync)
  }
}
