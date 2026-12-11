import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { SupabaseService } from '../supabase/supabase.service';
import { ObservationService } from './observation.service';

const PAGE_SIZE = 100;

@Injectable()
export class ObservationWorkerService {
  private readonly logger = new Logger(ObservationWorkerService.name);
  private running = false;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly observations: ObservationService,
  ) {}

  /** One cycle is bounded in memory and never overlaps another cycle in this process. */
  async runCycle(): Promise<void> {
    if (this.running) return;
    this.running = true;
    let checked = 0;
    let failed = 0;
    try {
      let cursor: string | null = null;
      for (;;) {
        let query = this.supabase.admin
          .from('alert_store_offers')
          .select('id')
          .not('source_url', 'is', null)
          .order('id')
          .limit(PAGE_SIZE);
        if (cursor !== null) query = query.gt('id', cursor);
        const { data, error } = await query;
        if (error || !data) throw new Error('Could not list store offers');
        if (data.length === 0) break;
        for (const offer of data) {
          try {
            await this.observations.observeOffer(
              offer.id as string,
              randomUUID(),
            );
            checked++;
          } catch {
            failed++;
          }
        }
        cursor = data[data.length - 1].id as string;
      }
      this.logger.log(
        JSON.stringify({
          event: 'observation_cycle_completed',
          checked,
          failed,
        }),
      );
    } finally {
      this.running = false;
    }
  }
}
