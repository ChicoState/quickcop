import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  SupabaseAuthGuard,
  type AuthedRequest,
} from '../auth/supabase-auth.guard';
import { ProductsService } from './products.service';

@Controller('products')
@UseGuards(SupabaseAuthGuard)
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(@Req() request: AuthedRequest) {
    return this.products.listForUser(request.user.id);
  }

  @Get('watched')
  watched(@Req() request: AuthedRequest) {
    return this.products.listForUser(request.user.id, true);
  }

  @Put(':id/watch')
  @HttpCode(204)
  watch(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.products.setWatched(request.user.id, id, true);
  }

  @Delete(':id/watch')
  @HttpCode(204)
  unwatch(@Req() request: AuthedRequest, @Param('id') id: string) {
    return this.products.setWatched(request.user.id, id, false);
  }

  @Get(':id/stock')
  stock(@Param('id') id: string) {
    return this.products.getStock(id);
  }
}
