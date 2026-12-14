import { Module } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { SupabaseModule } from '../supabase/supabase.module';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { ObservationService } from './observation.service';
import { PriceEvaluatorService } from './price-evaluator.service';
import { RestockEvaluatorService } from './restock-evaluator.service';

@Module({
  imports: [SupabaseModule],
  controllers: [ProductsController],
  providers: [
    ProductsService,
    ObservationService,
    PriceEvaluatorService,
    RestockEvaluatorService,
    SupabaseAuthGuard,
  ],
  exports: [
    ProductsService,
    ObservationService,
    PriceEvaluatorService,
    RestockEvaluatorService,
  ],
})
export class ProductsModule {}
