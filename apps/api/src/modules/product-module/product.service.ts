import { inject, injectable } from 'inversify';
import { ProductTypes } from '../common-module/types';
import { ProductRepository } from './product.repository';
import { AppError } from '../common-module/errors';
export interface ProductServiceInterface {
  list(search?: string, category?: string, stock?: string): ReturnType<ProductRepository['list']>;
  find(id: string): ReturnType<ProductService['find']>;
  movements(id: string, page: number): ReturnType<ProductService['movements']>;
}
@injectable()
export class ProductService implements ProductServiceInterface {
  constructor(@inject(ProductTypes.repository) private readonly repository: ProductRepository) {}
  list(search?: string, category?: string, stock?: string) {
    return this.repository.list(search, category, stock);
  }
  async find(id: string) {
    const p = await this.repository.find(id);
    if (!p) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
    return p;
  }
  async movements(id: string, page: number) {
    await this.find(id);
    return this.repository.movements(id, page);
  }
}
