import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthedRequest } from '../auth/supabase-auth.guard';
import {
  CreatePriceAlertDto,
  CreateRestockAlertDto,
  SetAlertEnabledDto,
  UpdatePriceAlertDto,
  UpdateRestockAlertDto,
  SetStoreExcludedDto,
} from './dto';
import { ProductAlertsService } from './product-alerts.service';
import { QuietHoursService } from './quiet-hours.service';
import { QuietHoursDto } from './quiet-hours.dto';
import { PushDevicesService } from './push-devices.service';
import { PushDeviceDto } from './push-device.dto';

@Controller('product-alerts')
@UseGuards(SupabaseAuthGuard)
export class ProductAlertsController {
  constructor(
    private readonly alerts: ProductAlertsService,
    private readonly quietHours: QuietHoursService,
    private readonly pushDevices: PushDevicesService,
  ) {}

  @Put('push-devices/:deviceId')
  @HttpCode(204)
  registerPushDevice(
    @Req() request: AuthedRequest,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
    @Body() body: PushDeviceDto,
  ) {
    if (!request.user.sessionId) throw new UnauthorizedException();
    return this.pushDevices.register(
      request.user.id,
      deviceId,
      request.user.sessionId,
      body.token,
    );
  }

  @Delete('push-devices/:deviceId')
  @HttpCode(204)
  removePushDevice(
    @Req() request: AuthedRequest,
    @Param('deviceId', ParseUUIDPipe) deviceId: string,
  ) {
    if (!request.user.sessionId) throw new UnauthorizedException();
    return this.pushDevices.remove(
      request.user.id,
      deviceId,
      request.user.sessionId,
    );
  }

  @Get('preferences/quiet-hours')
  getQuietHours(@Req() request: AuthedRequest) {
    return this.quietHours.get(request.user.id);
  }

  @Put('preferences/quiet-hours')
  saveQuietHours(@Req() request: AuthedRequest, @Body() body: QuietHoursDto) {
    return this.quietHours.save(request.user.id, body);
  }

  @Get()
  list(@Req() request: AuthedRequest) {
    return this.alerts.list(request.user.id);
  }

  @Get('page')
  listPage(
    @Req() request: AuthedRequest,
    @Query('after', new ParseUUIDPipe({ optional: true })) after?: string,
  ) {
    return this.alerts.listPage(request.user.id, after ?? null);
  }

  @Get('stores/page')
  listStorePage(
    @Req() request: AuthedRequest,
    @Query('after', new ParseUUIDPipe({ optional: true })) after?: string,
  ) {
    return this.alerts.listStoresPage(request.user.id, after ?? null);
  }

  @Get('stores')
  listStoreCatalog(@Req() request: AuthedRequest) {
    return this.alerts.listStores(request.user.id);
  }

  @Put('stores/:storeId/excluded')
  @HttpCode(204)
  setStoreExcluded(
    @Req() request: AuthedRequest,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() body: SetStoreExcludedDto,
  ) {
    return this.alerts.setStoreExcluded(
      request.user.id,
      storeId,
      body.excluded,
    );
  }

  @Get(':productId/stores')
  listStores(
    @Req() request: AuthedRequest,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.alerts.listEligibleStores(request.user.id, productId);
  }

  @Put(':id/restock-settings')
  @HttpCode(204)
  updateRestock(
    @Req() request: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateRestockAlertDto,
  ) {
    return this.alerts.updateRestock(request.user.id, id, body);
  }

  @Put(':id/price-settings')
  @HttpCode(204)
  updatePrice(
    @Req() request: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdatePriceAlertDto,
  ) {
    return this.alerts.updatePrice(request.user.id, id, body);
  }

  @Post(':id/baseline-reset')
  resetBaseline(
    @Req() request: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.alerts.resetBaseline(request.user.id, id);
  }

  @Patch(':id/enabled')
  @HttpCode(204)
  setEnabled(
    @Req() request: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SetAlertEnabledDto,
  ) {
    return this.alerts.setEnabled(request.user.id, id, body.enabled);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Req() request: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.alerts.remove(request.user.id, id);
  }

  @Post('price')
  createPrice(
    @Req() request: AuthedRequest,
    @Body() body: CreatePriceAlertDto,
  ) {
    return this.alerts.createPriceAlert(request.user.id, body);
  }

  @Post('restock')
  createRestock(
    @Req() request: AuthedRequest,
    @Body() body: CreateRestockAlertDto,
  ) {
    return this.alerts.createRestockAlert(request.user.id, body);
  }
}
