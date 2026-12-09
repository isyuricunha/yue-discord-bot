// In-memory metrics aggregator for the panel AI.
//
// Scope is intentionally modest: process-local counters that give the owner a
// live view of usage and latency. Counts reset on process restart; persistence
// belongs to a later iteration if the owner needs historical series.

type panel_ai_turn_metrics_input = {
  latencyMs: number
  ok: boolean
}

type panel_ai_metrics_snapshot = {
  since: string
  turns: {
    total: number
    ok: number
    failed: number
    latencySampleCount: number
    latencySampleLimit: number
    avgLatencyMs: number | null
    maxLatencyMs: number | null
  }
}

const MAX_LATENCY_SAMPLES = 500

class PanelAiMetrics {
  private readonly latencies: number[] = []
  private turnsTotal = 0
  private turnsOk = 0
  private turnsFailed = 0
  private readonly since = new Date()

  recordTurn(input: panel_ai_turn_metrics_input): void {
    this.turnsTotal += 1
    if (input.ok) this.turnsOk += 1
    else this.turnsFailed += 1

    this.latencies.push(Math.max(0, Math.round(input.latencyMs)))
    if (this.latencies.length > MAX_LATENCY_SAMPLES) this.latencies.shift()
  }

  snapshot(): panel_ai_metrics_snapshot {
    const latencies = this.latencies
    const avg = latencies.length
      ? Math.round(latencies.reduce((total, value) => total + value, 0) / latencies.length)
      : null

    return {
      since: this.since.toISOString(),
      turns: {
        total: this.turnsTotal,
        ok: this.turnsOk,
        failed: this.turnsFailed,
        latencySampleCount: latencies.length,
        latencySampleLimit: MAX_LATENCY_SAMPLES,
        avgLatencyMs: avg,
        maxLatencyMs: latencies.length ? Math.max(...latencies) : null,
      },
    }
  }
}

export const panel_ai_metrics = new PanelAiMetrics()
