const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object) => ({ 'application/json': { schema } });
const success = (schema: object, status = 200) => ({
  [status]: { description: 'Success', content: json(schema) },
});
const errors = Object.fromEntries(
  [400, 403, 404, 409, 413, 415, 429, 500, 503].map((code) => [
    code,
    { description: `${code} structured error`, content: json(ref('Error')) },
  ]),
);
const id = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };
const key = {
  name: 'Idempotency-Key',
  in: 'header',
  required: true,
  schema: { type: 'string', minLength: 8, maxLength: 128 },
  description:
    'Reuse this key on an unknown network outcome. A different payload with this key conflicts.',
};
const body = (name: string) => ({ required: true, content: json(ref(name)) });
const mutation = (summary: string, name: string, create = false) => ({
  summary,
  parameters: create ? [key] : [id, key],
  requestBody: body(name),
  responses: { ...success(ref('MutationReceipt'), create ? 201 : 200), ...errors },
});
const str = { type: 'string' };
const num = { type: 'integer' };
const uuid = { type: 'string', format: 'uuid' };
const date = { type: 'string', format: 'date-time' };
const statuses = ['PLACED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
const item = {
  type: 'object',
  additionalProperties: false,
  required: ['productId', 'quantity'],
  properties: { productId: uuid, quantity: { type: 'integer', minimum: 1, maximum: 999 } },
};
export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Orderdesk API',
    version: '1.0.0',
    description:
      'Local operations console. Anonymous sessions are correlation identifiers, not employee identities. All money is integer paise. Feature flags are enforced by the server. Mutations return a durable receipt; GET the order for its latest state.',
  },
  servers: [{ url: '/' }],
  paths: {
    '/api/products': {
      get: {
        summary: 'Active catalogue (at most 200 products)',
        parameters: ['search', 'category', 'stock'].map((name) => ({
          name,
          in: 'query',
          schema: name === 'stock' ? { type: 'string', enum: ['low', 'out'] } : str,
        })),
        responses: { ...success({ type: 'array', items: ref('Product') }), ...errors },
      },
    },
    '/api/products/{id}': {
      get: {
        summary: 'Product',
        parameters: [id],
        responses: { ...success(ref('Product')), ...errors },
      },
    },
    '/api/products/{id}/movements': {
      get: {
        summary: 'Inventory history, 50 per page',
        parameters: [
          id,
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 1000 } },
        ],
        responses: { ...success({ type: 'array', items: ref('Movement') }), ...errors },
      },
    },
    '/api/orders': {
      post: mutation('Place an order atomically', 'CreateOrder', true),
      get: {
        summary: 'Search and filter orders; UTC [from,to)',
        parameters: [
          ...['search', 'status', 'from', 'to', 'dateField', 'sort', 'direction'].map((name) => ({
            name,
            in: 'query',
            schema:
              name === 'status'
                ? { type: 'string', enum: statuses }
                : name === 'from' || name === 'to'
                  ? date
                  : name === 'dateField'
                    ? { type: 'string', enum: ['createdAtUtc', 'statusChangedAtUtc'] }
                    : name === 'sort'
                      ? {
                          type: 'string',
                          enum: ['createdAtUtc', 'statusChangedAtUtc', 'totalAmountInMinorUnits'],
                        }
                      : name === 'direction'
                        ? { type: 'string', enum: ['asc', 'desc'] }
                        : str,
          })),
          ...['page', 'pageSize'].map((name) => ({
            name,
            in: 'query',
            schema: {
              type: 'integer',
              minimum: 1,
              maximum: name === 'page' ? 1000 : 100,
              default: name === 'page' ? 1 : 15,
            },
          })),
        ],
        responses: {
          ...success({
            type: 'object',
            properties: {
              data: { type: 'array', items: ref('OrderSummary') },
              total: num,
              page: num,
              pageSize: num,
            },
          }),
          ...errors,
        },
      },
    },
    '/api/orders/summary': {
      get: {
        summary: 'All-time current-status operational queues',
        responses: {
          ...success({
            type: 'object',
            properties: {
              counts: { type: 'object', additionalProperties: num },
              recent: { type: 'array', items: ref('OrderSummary') },
              packing: { type: 'array', items: ref('OrderSummary') },
              dispatch: { type: 'array', items: ref('OrderSummary') },
              lowStock: { type: 'array', items: ref('Product') },
              scope: str,
            },
          }),
          ...errors,
        },
      },
    },
    '/api/orders/{id}': {
      get: {
        summary: 'Order detail with audit history',
        parameters: [id],
        responses: { ...success(ref('OrderDetail')), ...errors },
      },
    },
    '/api/orders/{id}/history': {
      get: {
        summary: 'Status and modification history',
        parameters: [id],
        responses: {
          ...success({
            type: 'object',
            properties: {
              history: { type: 'array', items: ref('History') },
              modifications: { type: 'array', items: ref('Modification') },
            },
          }),
          ...errors,
        },
      },
    },
    '/api/orders/{id}/status': {
      patch: mutation('Move to the next permitted state', 'StatusMutation'),
    },
    '/api/orders/{id}/cancel': {
      post: mutation('Cancel and restore current allocation exactly once', 'CancelMutation'),
    },
    '/api/orders/{id}/items': {
      patch: mutation('Enhanced: reduce existing quantities', 'ModifyMutation'),
    },
    '/api/orders/{id}/evidence': {
      get: {
        summary: 'Attached and own staged evidence',
        parameters: [id],
        responses: { ...success({ type: 'array', items: ref('Evidence') }), ...errors },
      },
      post: {
        summary: 'Stage a decoded image for the current revision',
        parameters: [id],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file', 'expectedVersion', 'evidenceType'],
                properties: {
                  file: { type: 'string', format: 'binary' },
                  expectedVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
                  evidenceType: { type: 'string', enum: ['PACKING_PROOF', 'DELIVERY_PROOF'] },
                },
              },
            },
          },
        },
        responses: { ...success(ref('Evidence'), 201), ...errors },
      },
    },
    '/api/orders/{id}/evidence/{evidenceId}': {
      get: {
        summary: 'View sanitized WebP evidence',
        parameters: [id, { name: 'evidenceId', in: 'path', required: true, schema: uuid }],
        responses: {
          200: {
            description: 'Image',
            content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } },
          },
          ...errors,
        },
      },
    },
    '/api/verifications/mobile/send': {
      post: {
        summary: 'Enhanced: simulate a six-digit OTP',
        requestBody: body('SendVerification'),
        responses: {
          ...success({
            type: 'object',
            properties: {
              challengeId: uuid,
              expiresAtUtc: date,
              resendAfterSeconds: num,
              delivery: str,
            },
          }),
          ...errors,
        },
      },
    },
    '/api/verifications/mobile/resend': {
      post: {
        summary: 'Resend after 30 seconds; at most twice',
        requestBody: body('Challenge'),
        responses: {
          ...success({
            type: 'object',
            properties: { challengeId: uuid, resendAfterSeconds: num, delivery: str },
          }),
          ...errors,
        },
      },
    },
    '/api/verifications/mobile/verify': {
      post: {
        summary: 'Verify and obtain a five-minute session-bound proof',
        requestBody: body('Verify'),
        responses: {
          ...success({
            type: 'object',
            properties: { verificationProof: str, mobileNumber: str, expiresInSeconds: num },
          }),
          ...errors,
        },
      },
    },
    '/api/verifications/mobile/{id}/mock-delivery': {
      get: {
        summary: 'Development only: synthetic +919000000000–99 simulated inbox',
        parameters: [id],
        responses: {
          ...success({ type: 'object', properties: { code: str, label: str } }),
          ...errors,
        },
      },
    },
    '/api/config': {
      get: { summary: 'Read enabled capabilities', responses: success(ref('Capabilities')) },
    },
    '/api/health': {
      get: {
        summary: 'Liveness (no dependency I/O)',
        responses: success({ type: 'object', properties: { status: str } }),
      },
    },
    '/api/readiness': {
      get: {
        summary: 'Database and Redis readiness',
        responses: { ...success({ type: 'object', properties: { status: str } }), ...errors },
      },
    },
  },
  components: {
    schemas: {
      Error: {
        type: 'object',
        required: ['error', 'requestId'],
        properties: {
          error: {
            type: 'object',
            properties: {
              code: str,
              message: str,
              details: {
                type: 'object',
                additionalProperties: true,
                properties: {
                  fields: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['field', 'messages'],
                      properties: { field: str, messages: { type: 'array', items: str } },
                    },
                  },
                },
              },
            },
          },
          requestId: uuid,
        },
        example: {
          error: {
            code: 'INSUFFICIENT_STOCK',
            message:
              'Wireless Mouse has insufficient stock. No order was created and no stock was deducted.',
            details: { requestedQuantity: 6, availableQuantity: 5 },
          },
          requestId: '00000000-0000-4000-8000-000000000001',
        },
      },
      Product: {
        type: 'object',
        properties: {
          id: uuid,
          sku: str,
          name: str,
          description: str,
          category: str,
          priceInMinorUnits: num,
          availableStock: num,
        },
      },
      CreateOrder: {
        type: 'object',
        additionalProperties: false,
        required: ['items'],
        properties: {
          items: { type: 'array', minItems: 1, maxItems: 30, items: item },
          customerName: { type: 'string', minLength: 2, maxLength: 120 },
          mobileNumber: { type: 'string', pattern: '^\\+[1-9]\\d{7,14}$' },
          verificationProof: str,
          deliveryAddress: ref('Address'),
        },
        example: { items: [{ productId: '10000000-0000-4000-8000-000000000001', quantity: 2 }] },
      },
      Address: {
        type: 'object',
        additionalProperties: false,
        required: ['addressLine1', 'city', 'state', 'postalCode', 'country'],
        properties: {
          addressLine1: str,
          addressLine2: str,
          landmark: str,
          city: str,
          state: str,
          postalCode: str,
          country: str,
        },
      },
      MutationReceipt: {
        type: 'object',
        required: ['id', 'orderReference', 'status', 'version'],
        properties: {
          id: uuid,
          orderReference: str,
          status: { type: 'string', enum: statuses },
          version: num,
        },
        example: {
          id: '00000000-0000-4000-8000-000000000001',
          orderReference: 'ORD-100001',
          status: 'PLACED',
          version: 1,
        },
      },
      CancelMutation: {
        type: 'object',
        additionalProperties: false,
        required: ['expectedVersion'],
        properties: {
          expectedVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
          reason: { type: 'string', minLength: 3, maxLength: 500 },
        },
      },
      StatusMutation: {
        type: 'object',
        additionalProperties: false,
        required: ['expectedVersion', 'status'],
        properties: {
          expectedVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
          status: { type: 'string', enum: statuses },
          reason: { type: 'string', minLength: 3, maxLength: 500 },
          evidenceIds: { type: 'array', maxItems: 3, items: uuid },
        },
      },
      ModifyMutation: {
        type: 'object',
        additionalProperties: false,
        required: ['expectedVersion', 'items', 'reason'],
        properties: {
          expectedVersion: { type: 'integer', minimum: 1, maximum: 2147483647 },
          reason: { type: 'string', minLength: 3, maxLength: 500 },
          repacked: { type: 'boolean' },
          items: {
            type: 'array',
            minItems: 1,
            maxItems: 30,
            items: {
              ...item,
              properties: {
                productId: uuid,
                quantity: { type: 'integer', minimum: 0, maximum: 999 },
              },
            },
          },
        },
      },
      OrderSummary: {
        type: 'object',
        properties: {
          id: uuid,
          orderReference: str,
          status: { type: 'string', enum: statuses },
          version: num,
          totalAmountInMinorUnits: num,
          originalTotalAmountInMinorUnits: num,
          currency: str,
          createdAtUtc: date,
          modifiedAtUtc: date,
          statusChangedAtUtc: date,
          distinctProducts: num,
          totalQuantity: num,
          customerNameSnapshot: { type: 'string', nullable: true },
          customerMobileMasked: { type: 'string', nullable: true },
        },
      },
      OrderDetail: {
        allOf: [
          ref('OrderSummary'),
          {
            type: 'object',
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: uuid,
                    productId: uuid,
                    productNameSnapshot: str,
                    productSkuSnapshot: str,
                    unitPriceInMinorUnits: num,
                    originalQuantity: num,
                    quantity: num,
                    lineTotalInMinorUnits: num,
                  },
                },
              },
              history: { type: 'array', items: ref('History') },
              modifications: { type: 'array', items: ref('Modification') },
              evidence: { type: 'array', items: ref('Evidence') },
              allowedActions: { type: 'array', items: { type: 'string', enum: statuses } },
              cancellationReason: { type: 'string', nullable: true },
              customerMobileSnapshot: { type: 'string', nullable: true },
              deliveryAddressSnapshot: { ...ref('Address'), nullable: true },
            },
          },
        ],
      },
      History: {
        type: 'object',
        properties: {
          id: uuid,
          previousStatus: { type: 'string', nullable: true, enum: statuses },
          newStatus: { type: 'string', enum: statuses },
          reason: { type: 'string', nullable: true },
          createdAtUtc: date,
        },
      },
      Modification: {
        type: 'object',
        properties: {
          id: uuid,
          previousVersion: num,
          resultingVersion: num,
          reason: str,
          previousTotalInMinorUnits: num,
          resultingTotalInMinorUnits: num,
          createdAtUtc: date,
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                productId: uuid,
                previousQuantity: num,
                resultingQuantity: num,
                restoredQuantity: num,
              },
            },
          },
        },
      },
      Evidence: {
        type: 'object',
        properties: {
          id: uuid,
          evidenceType: { type: 'string', enum: ['PACKING_PROOF', 'DELIVERY_PROOF'] },
          orderVersion: num,
          orderStatusHistoryId: { ...uuid, nullable: true },
          createdAtUtc: date,
          url: str,
        },
      },
      Movement: {
        type: 'object',
        properties: {
          id: uuid,
          productId: uuid,
          orderId: { ...uuid, nullable: true },
          movementType: str,
          quantityDelta: num,
          balanceBefore: num,
          balanceAfter: num,
          createdAtUtc: date,
          order: { type: 'object', nullable: true, properties: { orderReference: str } },
        },
      },
      Capabilities: {
        type: 'object',
        properties: Object.fromEntries(
          [
            'mobileVerification',
            'deliveryDetails',
            'partialCancellation',
            'packingEvidence',
            'deliveryEvidence',
            'deliveredStatus',
            'requirePackingEvidence',
            'requireDeliveryEvidence',
            'mockInspection',
          ].map((k) => [k, { type: 'boolean' }]),
        ),
      },
      SendVerification: {
        type: 'object',
        additionalProperties: false,
        required: ['mobileNumber'],
        properties: { mobileNumber: { type: 'string', pattern: '^\\+[1-9]\\d{7,14}$' } },
      },
      Challenge: {
        type: 'object',
        additionalProperties: false,
        required: ['challengeId'],
        properties: { challengeId: uuid },
      },
      Verify: {
        type: 'object',
        additionalProperties: false,
        required: ['challengeId', 'code'],
        properties: { challengeId: uuid, code: { type: 'string', pattern: '^\\d{6}$' } },
      },
    },
  },
};
