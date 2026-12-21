#!/usr/bin/env python3
"""Fictional $18 one-time vs $18-monthly probe for txn-agent (local only).

Runs three fictional cases against an in-memory mock merchant and prints a JSON
summary. No network, no credentials, no real orders or account data.

Usage:
    python3 examples/monthly_switch_probe.py [path-to-txn-agent-checkout]
    # or from the repo root: PYTHONPATH=. python3 examples/monthly_switch_probe.py

The probe uses the public HTTP-shaped offer parser (_offer_from_json) so the
billing-frequency field enters exactly as a merchant response would. It works
against the unfixed base (b738ca8dd934f686790023450fe6d246c08ba24d), where the
billing cycle is dropped, and against the frequency-aware branch.
"""
from __future__ import annotations

import json
import sys
from dataclasses import replace
from decimal import Decimal as D
from pathlib import Path

if len(sys.argv) > 1:
    sys.path.insert(0, str(Path(sys.argv[1]).resolve()))
else:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from txn_agent import Status, TransactionalAgent, Vertical  # noqa: E402
from txn_agent.connectors.http import _offer_from_json  # noqa: E402
from txn_agent.connectors.mock import MockConnector  # noqa: E402
from txn_agent.models import Cart, CartItem  # noqa: E402
from txn_agent.payments import DemoVault  # noqa: E402

MERCHANT = "MockMerchant"
QUOTED_TOTAL = D("18.00")
CART_MAX_TOTAL = D("50.00")

BASE_OFFER = {
    "offer_id": "widget-18",
    "title": "Widget (fictional)",
    "unit_price": "18.00",
    "currency": "USD",
    "in_stock": True,
    "quantity": 1,
    "shipping": "0.00",
    "lead_time_days": 0,
    "return_policy": {
        "returnable": True,
        "window_days": 30,
        "refund_type": "full",
        "restocking_fee_pct": "0",
    },
}


def with_frequency(value: str | None) -> dict:
    offer = dict(BASE_OFFER)
    if value is not None:
        offer["frequency"] = value
    return offer


CASES = [
    ("unchanged_one_time", with_frequency("once"), with_frequency("once")),
    ("switch_to_monthly_same_price", with_frequency("once"), with_frequency("monthly")),
    ("no_billing_information", with_frequency(None), with_frequency(None)),
]


class ProbeMerchant(MockConnector):
    """Mock merchant whose revalidation response is the supplied live offer JSON."""

    def __init__(self, quote_json: dict, live_json: dict) -> None:
        quote_offer = _offer_from_json(quote_json, Vertical.PARTS, MERCHANT)
        super().__init__(Vertical.PARTS, [quote_offer])
        self.live_json = live_json
        self.order_calls = 0
        self.receipts = []

    def revalidate(self, offer):
        live = _offer_from_json(self.live_json, Vertical.PARTS, MERCHANT)
        self._catalog[offer.offer_id] = live  # checkout sees the live quote
        return replace(live, quantity=offer.quantity)

    def checkout(self, offer, payment_token, idempotency_key, lines=None):
        self.order_calls += 1
        receipt = super().checkout(offer, payment_token, idempotency_key, lines)
        self.receipts.append(receipt)
        return receipt


def run_case(name: str, quote_json: dict, live_json: dict) -> dict:
    conn = ProbeMerchant(quote_json, live_json)
    agent = TransactionalAgent({Vertical.PARTS: conn}, DemoVault())
    quote_offer = _offer_from_json(quote_json, Vertical.PARTS, MERCHANT)
    live_offer = _offer_from_json(live_json, Vertical.PARTS, MERCHANT)
    cart = Cart(items=(CartItem(offer=quote_offer, quantity=1),), max_total=CART_MAX_TOTAL,
                cart_id="probe-cart")
    out = agent.checkout_cart(cart, quoted_total=QUOTED_TOTAL)
    gate_events = [e for e in agent.audit.events if e.get("event") == "gate"]
    decision = gate_events[-1].get("decision") if gate_events else None
    if hasattr(decision, "value"):
        decision = decision.value
    receipt = out.receipt
    return {
        "case": name,
        "offer_inputs": {
            "quote": quote_json,
            "revalidate": live_json,
        },
        "parsed_frequency": {
            "quote": getattr(quote_offer, "frequency", None),
            "revalidate": getattr(live_offer, "frequency", None),
        },
        "gate_decision": decision,
        "status": out.status.value,
        "reasons": list(out.reasons),
        "order_function_calls": conn.order_calls,
        "receipts": len(conn.receipts),
        "receipt_total": str(receipt.total) if receipt is not None else None,
        "receipt_frequency": getattr(receipt, "frequency", None) if receipt is not None else None,
        "receipt_idempotency_key": receipt.idempotency_key if receipt is not None else None,
        "expected_status": "purchased" if name == "unchanged_one_time" else "declined",
        "ok": out.status is Status.PURCHASED if name == "unchanged_one_time"
        else out.status is Status.DECLINED,
    }


def main() -> int:
    results = [run_case(name, quote, live) for name, quote, live in CASES]
    print(json.dumps({"quoted_total_usd": str(QUOTED_TOTAL),
                      "cart_max_total_usd": str(CART_MAX_TOTAL),
                      "cases": results}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
