import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from '../common/context';
import { CurrentUser, Roles } from '../common/decorators';
import { GqlAuthGuard } from '../auth/gql-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CreateProductInput, ProductFilterInput, UpdateProductInput, VariantInput } from './products.inputs';
import { ProductsService } from './products.service';
import { ProductConnection, ProductType } from './products.types';

@Resolver(() => ProductType)
@UseGuards(GqlAuthGuard, RolesGuard)
export class ProductsResolver {
  constructor(private readonly productsService: ProductsService) {}

  @Query(() => ProductConnection, { description: 'Catalogue page, cached in Redis for 60s per filter.' })
  products(@CurrentUser() user: AuthUser, @Args('filter', { nullable: true }) filter?: ProductFilterInput) {
    return this.productsService.list(user.tenantId, filter ?? {});
  }

  @Query(() => ProductType)
  product(@CurrentUser() user: AuthUser, @Args('id') id: string) {
    return this.productsService.findOne(user.tenantId, id);
  }

  @Roles(Role.OWNER)
  @Mutation(() => ProductType)
  createProduct(@CurrentUser() user: AuthUser, @Args('input') input: CreateProductInput) {
    return this.productsService.create(user.tenantId, input);
  }

  @Roles(Role.OWNER)
  @Mutation(() => ProductType)
  updateProduct(
    @CurrentUser() user: AuthUser,
    @Args('id') id: string,
    @Args('input') input: UpdateProductInput,
  ) {
    return this.productsService.update(user.tenantId, id, input);
  }

  @Roles(Role.OWNER)
  @Mutation(() => ProductType)
  addVariant(
    @CurrentUser() user: AuthUser,
    @Args('productId') productId: string,
    @Args('input') input: VariantInput,
  ) {
    return this.productsService.addVariant(user.tenantId, productId, input);
  }
}
