import type { AgentEvent } from '@magician/contracts';
import type { ReportPort } from './session.js';

type Log = (msg: string, err?: unknown) => void;

/** Reports agent events to the API. Never rejects: a failed report is only logged. */
export class ApiReporter implements ReportPort {
  constructor(
    private readonly apiUrl: string,
    private readonly showId: string,
    private readonly agentSecret: string,
    private readonly log: Log,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async report(event: AgentEvent): Promise<void> {
    try {
      const res = await this.fetchImpl(`${this.apiUrl}/internal/shows/${this.showId}/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-agent-secret': this.agentSecret },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) this.log(`report ${event.type} failed with status ${res.status}`);
    } catch (err) {
      this.log(`report ${event.type} failed`, err);
    }
  }
}
