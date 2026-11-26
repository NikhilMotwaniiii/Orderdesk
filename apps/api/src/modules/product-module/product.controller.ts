import { inject } from 'inversify';
import { controller, httpGet, request } from 'inversify-express-utils';
import type { Request } from 'express';
import { IsIn, IsOptional, IsString, Length, Max, Min, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import { BaseController } from '../common-module/base';
import { ProductTypes } from '../common-module/types';
import type { ProductServiceInterface } from './product.service';
class FilterPayload {
  @IsOptional() @IsString() @Length(0, 80) search?: string;
  @IsOptional() @IsString() @Length(0, 60) category?: string;
  @IsOptional() @IsIn(['low', 'out']) stock?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(1000) page = 1;
}
@controller('/api/products')
export class ProductController extends BaseController {
  constructor(@inject(ProductTypes.service) private readonly service: ProductServiceInterface) {
    super();
  }
  @httpGet('/') async list(@request() req: Request) {
    const p = this.payload(req.query, FilterPayload);
    return this.service.list(p.search, p.category, p.stock);
  }
  @httpGet('/:id/movements') async movements(@request() req: Request) {
    const p = this.payload(req.query, FilterPayload);
    return this.service.movements(this.uuid(req.params.id!), p.page);
  }
  @httpGet('/:id') async find(@request() req: Request) {
    return this.service.find(this.uuid(req.params.id!));
  }
}
