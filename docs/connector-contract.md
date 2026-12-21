# Merchant HTTP contract

`HttpConnector` speaks a small JSON-over-HTTP contract. Any merchant or aggregator API
that can expose (or adapter into) these three endpoints works with txn-agent unchanged.

All examples use base URL `https://parts.example.com/v1`.

## Authentication

Every request carries a bearer token (API key or OAuth token issued per agent/delegate):

```
Authorization: Bearer <merchant_api_token>
```

## 1. Search — `POST /offers/search`

Request:

```json
{
  "query": "dishwasher lower rack wheel kit",
  "quantity": 2,
  "currency": "USD"
}
```

Response `200`:

```json
{
  "offers": [
    {
      "offer_id": "off_8fa2",
      "title": "Dishwasher lower rack wheel kit",
      "unit_price": "24.99",
      "currency": "USD",
      "in_stock": true,
      "quantity": 2,
      "shipping": "4.99",
      "lead_time_days": 2,
      "frequency": "once",
      "expires_at": "2026-10-03T15:30:00Z",
      "return_policy": {
        "returnable": true,
        "window_days": 30,
        "refund_type": "full",
        "restocking_fee_pct": "0"
      }
    }
  ]
}
```

Money and percentages are decimal **strings** — never floats.

`frequency` is optional and defaults to `"once"` (one-time purchase). Recurring cycles
such as `"monthly"`, `"weekly"` or `"annual"` must be returned on every search and
revalidation response: recurring offers require human confirmation, and a change from
`"once"` to a recurring cycle (or vice versa) between the quoted offer and revalidation
forces confirmation even when the price is unchanged.

## 2. Revalidate — `GET /offers/{offer_id}?quantity=N`

Returns the same offer shape with the *live* price/stock/policy/billing `frequency`.
Called immediately before checkout; the gate re-evaluates on this data. `404` is
treated as `in_stock: false`.

## 3. Checkout — `POST /orders`

Request:

```json
{
  "idempotency_key": "9f1c... (32 hex chars)",
  "payment_token": "tok_...",
  "lines": [
    {"offer_id": "off_8fa2", "quantity": 2}
  ]
}
```

The merchant **MUST** dedupe on `idempotency_key`: a repeated request with the same key
returns the original order without creating a second one.

Response `201` (or `200` on idempotent replay):

```json
{
  "order_id": "ord_5501",
  "status": "confirmed",
  "total": "54.97",
  "frequency": "once",
  "items": [["off_8fa2", 2]]
}
```

`frequency` in the checkout response is optional; when omitted, txn-agent records the
live offer's frequency on the receipt (a multi-line cart with mixed frequencies is
recorded as `"mixed"` in the mock connector).

Errors: `402`/`422` with `{"error": "..."}` surface as `CheckoutError`.
