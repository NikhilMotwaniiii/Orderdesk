import { inject } from 'inversify';
import {
  controller,
  httpGet,
  httpPatch,
  httpPost,
  request,
  response,
} from 'inversify-express-utils';
import type { Request, Response } from 'express';
import { BaseController } from '../../common-module/base';
import { OrderTypes } from '../../common-module/types';
import {
  CreateOrderPayload,
  ListOrdersPayload,
  StatusPayload,
  CancelOrderPayload,
  ModifyOrderPayload,
} from '../payloads/order.payloads';
import type { OrderReadInterface } from '../services/order.service';
import type { PlacementInterface } from '../services/order-placement.service';
import type { FulfilmentInterface } from '../services/order-fulfilment.service';
import type { ModificationInterface } from '../services/order-modification.service';
@controller('/api/orders')
export class OrderController extends BaseController {
  constructor(
    @inject(OrderTypes.read) private readonly read: OrderReadInterface,
    @inject(OrderTypes.placement) private readonly placement: PlacementInterface,
    @inject(OrderTypes.fulfilment) private readonly fulfilment: FulfilmentInterface,
    @inject(OrderTypes.modification) private readonly modification: ModificationInterface,
  ) {
    super();
  }
  @httpGet('/') list(@request() req: Request) {
    return this.read.list(this.payload(req.query, ListOrdersPayload));
  }
  @httpGet('/summary') dashboard() {
    return this.read.dashboard();
  }
  @httpPost('/') async create(@request() req: Request, @response() res: Response) {
    const result = await this.placement.create(
      this.payload(req.body, CreateOrderPayload),
      req.get('Idempotency-Key'),
    );
    return res.status(201).json(result);
  }
  @httpPatch('/:id/status') status(@request() req: Request) {
    return this.fulfilment.status(
      this.uuid(req.params.id!),
      this.payload(req.body, StatusPayload),
      req.get('Idempotency-Key'),
    );
  }
  @httpPost('/:id/cancel') cancel(@request() req: Request) {
    return this.fulfilment.cancel(
      this.uuid(req.params.id!),
      this.payload(req.body, CancelOrderPayload),
      req.get('Idempotency-Key'),
    );
  }
  @httpPatch('/:id/items') modify(@request() req: Request) {
    return this.modification.modify(
      this.uuid(req.params.id!),
      this.payload(req.body, ModifyOrderPayload),
      req.get('Idempotency-Key'),
    );
  }
  @httpGet('/:id/history') async history(@request() req: Request) {
    const o = await this.read.detail(this.uuid(req.params.id!));
    return { history: o.history, modifications: o.modifications };
  }
  @httpGet('/:id') detail(@request() req: Request) {
    return this.read.detail(this.uuid(req.params.id!));
  }
}
