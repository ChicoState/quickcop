import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class RestockEvaluatorService {
  constructor(private readonly supabase: SupabaseService) {}

  async processBatch(): Promise<number> {
    let processed = 0;
    while (processed < 100) {
      const { data, error } = await this.supabase.admin.rpc(
        'process_next_restock_observation',
      );
      if (error || typeof data !== 'boolean')
        throw new Error('Restock evaluation failed');
      if (!data) break;
      processed++;
    }
    return processed;
  }
}
