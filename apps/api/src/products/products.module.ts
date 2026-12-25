import { Module } from '@nestjs/common';
import { CatalogCacheService } from './catalog-cache.service';
import { ProductsResolver } from './products.resolver';
import { ProductsService } from './products.service';

@Module({
  providers: [ProductsService, ProductsResolver, CatalogCacheService],
  exports: [ProductsService, CatalogCacheService],
})
export class ProductsModule {}
