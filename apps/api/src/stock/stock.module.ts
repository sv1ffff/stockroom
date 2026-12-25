import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module';
import { StockResolver } from './stock.resolver';
import { StockService } from './stock.service';

@Module({
  imports: [ProductsModule],
  providers: [StockService, StockResolver],
  exports: [StockService],
})
export class StockModule {}
