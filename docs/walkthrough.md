# Evaluator walkthrough

Run the quick start in the README. Open `http://localhost:3000`. There is no login.

1. **Overview:** inspect current packing/dispatch queues and low-stock products. Every count comes from persisted data. The date scope is all time/current status. Summary cards open the appropriate filtered list.
2. **Create:** choose New order, search for a keyboard and add it, then add a cable. Adjust quantities in the persistent on-screen summary. Unavailable headphones/speaker remain visible and cannot be selected. Place the order, copy its reference and open the detail.
3. **Find:** open Orders, paste the reference, choose a status/date range and inspect its line items. The URL retains filters; sort and paginate on the server. Created and last-status-change timestamps are separate.
4. **Fulfil:** mark the order Packed and then Shipped. There is no skipped transition. Direct API attempts to skip or go backwards return 409 even if made outside the UI.
5. **Cancel:** place two mice, then cancel from Placed (or Packed). The confirmation lists quantities to release and explains irreversibility. The stock returns to its previous balance. Historical value is labelled as not payable. A second cancellation cannot release stock again.
6. **Inspect inventory:** open a product's History. Initial stock, allocations and releases include before/after balances and links to their orders. The screen is read-only.
7. **Restart:** restart API/web without deleting volumes and confirm orders/balances remain. Re-run seed and confirm it preserves changed balances.

## Mandatory stock rollback example

On a fresh catalogue, mouse stock is five and headphone stock is zero. Send a multi-item order requesting two mice and one headphone through Swagger `/api/docs`. The request returns `INSUFFICIENT_STOCK`, creates no order and leaves mouse stock at five. The browser entry screen prevents selecting known unavailable products; the API still rejects stale or direct requests independently.

To demonstrate browser feedback, add one mouse and enter 999 as its quantity in the cart. Placement fails, preserves the cart, highlights the stock conflict and reports requested/available quantities. No order or stock deduction is committed. For an interrupted network outcome, retry the same logical action; its key remains stable.

## Enhanced operations

Set `APP_MODE=enhanced`, `MOCK_OTP_INSPECTION=true`, then restart API/init services. The mock inbox is development-only and rejects production configuration.

1. Add products, continue to customer, enter synthetic `+919000000021`, and send a code.
2. Open the simulated inbox, copy the displayed six-digit code and verify it. No real SMS is sent.
3. Enter a synthetic name/address, review the complete order and place it. The address is an immutable order snapshot.
4. Reduce an item's quantity. Confirm the released units and revised total. The order status/time stays unchanged while its revision and modification history advance.
5. Mark Packed; choose a JPEG/PNG/WebP file or use the camera input. Preview/upload it, then confirm the transition. A failed/conflicting transition never attaches evidence.
6. Packed reductions require confirmation that items were physically removed and the parcel repacked. Previous packing evidence remains labelled with its earlier revision.
7. Ship, then mark Delivered, optionally attaching delivery evidence. Delivered orders are terminal.

## Actual screenshots

These are captures of the implemented local browser application, not generated mockups. All data is synthetic. The QA API used real PostgreSQL and the explicitly documented test-only rate-limit double because this sandbox cannot run Redis.

| Screen                         | Capture                              |
| ------------------------------ | ------------------------------------ |
| Overview                       | `screenshots/overview.png`           |
| Order entry                    | `screenshots/create-order.png`       |
| Orders                         | `screenshots/orders.png`             |
| Detail                         | `screenshots/order-detail.png`       |
| Inventory                      | `screenshots/inventory.png`          |
| Stock conflict                 | `screenshots/insufficient-stock.png` |
| Enhanced customer verification | `screenshots/enhanced-checkout.png`  |
| Enhanced fulfilment/evidence   | `screenshots/enhanced-order.png`     |
| Mobile order entry             | `screenshots/mobile-order-entry.png` |
