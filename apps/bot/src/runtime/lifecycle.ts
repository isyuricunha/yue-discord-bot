export type lifecycle_service = {
  start: () => void | Promise<void>
  stop: () => void | Promise<void>
}

type registered_service = {
  name: string
  stop: () => void | Promise<void>
}

export type lifecycle_stop_error = {
  name: string
  error: unknown
}

export class RuntimeLifecycle {
  private readonly starts = new Set<Promise<void>>()
  private readonly services: registered_service[] = []
  private stop_promise: Promise<lifecycle_stop_error[]> | null = null
  private stopping = false

  async start_service(name: string, service: lifecycle_service): Promise<void> {
    if (this.stopping) {
      throw new Error(`Cannot start ${name}: runtime lifecycle is stopping`)
    }

    // Register the startup promise before invoking user code. A signal may
    // arrive while a worker is acquiring its database or Discord resources.
    const starting = Promise.resolve().then(async () => {
      try {
        await service.start()
      } catch (error) {
        try { await service.stop() } catch { /* Preserve the original startup error. */ }
        throw error
      }
      this.services.push({ name, stop: () => service.stop() })
    })
    this.starts.add(starting)
    try { await starting } finally { this.starts.delete(starting) }
  }

  register_started(name: string, stop: () => void | Promise<void>): void {
    if (this.stopping) {
      void Promise.resolve()
        .then(() => stop())
        .catch(() => undefined)
      return
    }

    this.services.push({ name, stop })
  }

  stop_all(): Promise<lifecycle_stop_error[]> {
    if (this.stop_promise) return this.stop_promise

    this.stopping = true
    this.stop_promise = this.stop_registered_services()
    return this.stop_promise
  }

  count(): number {
    return this.services.length
  }

  private async stop_registered_services(): Promise<lifecycle_stop_error[]> {
    await Promise.allSettled(this.starts)
    const errors: lifecycle_stop_error[] = []

    for (const service of [...this.services].reverse()) {
      try {
        await service.stop()
      } catch (error) {
        errors.push({ name: service.name, error })
      }
    }

    this.services.length = 0
    return errors
  }
}
