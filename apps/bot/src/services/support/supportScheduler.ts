import type { Client } from 'discord.js'
import { logger } from '../../utils/logger'
import { safe_error_details } from '../../utils/safe_error'
import { supportService } from './support.service'

export class SupportScheduler {
  private timer: NodeJS.Timeout | null = null
  private running: Promise<void> | null = null

  constructor(
    private readonly client: Client,
    private readonly service: Pick<typeof supportService, 'run_expiration_batch' | 'run_reminder_batch' | 'run_role_reconciliation_batch'> = supportService,
  ) {}

  start() {
    if (this.timer) return
    const tick = () => {
      if (this.running) return
      this.running = this.run().catch(error => {
        logger.error({ err: safe_error_details(error) }, 'Support scheduler failed')
      }).finally(() => { this.running = null })
    }
    this.timer = setInterval(tick, 5 * 60 * 1000)
    tick()
  }

  async stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    await this.running
  }

  private async run() {
      await this.service.run_expiration_batch(this.client)
      await this.service.run_role_reconciliation_batch(this.client)
      await this.service.run_reminder_batch(this.client)

  }
}
