from dataclasses import replace
from decimal import Decimal as D

from txn_agent import Status, TransactionalAgent, Vertical
from txn_agent.agent import cart_idempotency_key, idempotency_key
from txn_agent.connectors.http import _offer_from_json
from txn_agent.connectors.mock import MockConnector
from txn_agent.models import (
    Cart,
    CartItem,
    Intent,
    Offer,
    ReturnPolicy,
    offer_from_dict,
    to_dict,
)
from txn_agent.payments import DemoVault
from txn_agent.policy import Decision, PolicyConfig, evaluate


def _offer(frequency: str = "once", price: str = "18") -> Offer:
    return Offer("widget-18", Vertical.PARTS, "MockMerchant", "Widget", D(price), True,
                 ReturnPolicy(True, 30), frequency=frequency)


def test_offer_defaults_to_one_time_and_carries_frequency():
    once = _offer()
    monthly = _offer("Monthly")
    assert once.frequency == "once" and once.is_recurring is False
    assert monthly.frequency == "monthly" and monthly.is_recurring is True


def test_frequency_survives_dict_and_http_serialization():
    monthly = _offer("monthly")
    assert to_dict(monthly)["frequency"] == "monthly"
    assert offer_from_dict(to_dict(monthly)).frequency == "monthly"
    assert offer_from_dict(to_dict(_offer())).frequency == "once"
    from_http = _offer_from_json(
        {"offer_id": "widget-18", "title": "Widget", "unit_price": "18",
         "in_stock": True, "frequency": "monthly"},
        Vertical.PARTS, "MockMerchant")
    assert from_http.frequency == "monthly" and from_http.is_recurring
    missing_http = _offer_from_json(
        {"offer_id": "widget-18", "title": "Widget", "unit_price": "18", "in_stock": True},
        Vertical.PARTS, "MockMerchant")
    assert missing_http.frequency == "unknown" and missing_http.is_recurring


def test_recurring_offer_requires_confirmation_even_under_cap():
    conn = MockConnector(Vertical.PARTS, [_offer("monthly")])
    agent = TransactionalAgent({Vertical.PARTS: conn}, DemoVault(),
                               policy=PolicyConfig(), confirm=lambda offer, gate: False)
    cart = Cart(items=(CartItem(offer=_offer("monthly")),), max_total=D("50"))
    out = agent.checkout_cart(cart, quoted_total=D("18"))
    assert out.status is Status.DECLINED
    assert any("recurring billing (monthly) requires confirmation" in r for r in out.reasons)
    assert len(conn.orders) == 0


def test_recurring_offer_can_be_approved_and_receipt_keeps_frequency():
    conn = MockConnector(Vertical.PARTS, [_offer("monthly")])
    agent = TransactionalAgent({Vertical.PARTS: conn}, DemoVault(),
                               confirm=lambda offer, gate: True)
    cart = Cart(items=(CartItem(offer=_offer("monthly")),), max_total=D("50"))
    out = agent.checkout_cart(cart, quoted_total=D("18"))
    assert out.status is Status.PURCHASED
    assert out.receipt is not None and out.receipt.frequency == "monthly"
    assert out.receipt.total == D("18")


def test_same_price_switch_to_monthly_forces_confirmation_and_no_order():
    once = _offer("once")
    conn = MockConnector(Vertical.PARTS, [once])
    conn.frequency_overrides["widget-18"] = "monthly"  # $18, but now renews monthly
    agent = TransactionalAgent({Vertical.PARTS: conn}, DemoVault(),
                               policy=PolicyConfig(), confirm=lambda offer, gate: False)
    cart = Cart(items=(CartItem(offer=once),), max_total=D("50"))
    out = agent.checkout_cart(cart, quoted_total=D("18"))
    assert out.status is Status.DECLINED
    assert any("billing frequency changed since quote (once -> monthly)" in r
               for r in out.reasons)
    assert any("recurring billing (monthly) requires confirmation" in r for r in out.reasons)
    assert len(conn.orders) == 0  # unchanged mock order function never ran


def test_same_price_switch_to_monthly_approved_records_monthly_receipt():
    once = _offer("once")
    conn = MockConnector(Vertical.PARTS, [once])
    conn.frequency_overrides["widget-18"] = "monthly"
    agent = TransactionalAgent({Vertical.PARTS: conn}, DemoVault(),
                               confirm=lambda offer, gate: True)
    cart = Cart(items=(CartItem(offer=once),), max_total=D("50"))
    out = agent.checkout_cart(cart, quoted_total=D("18"))
    assert out.status is Status.PURCHASED
    assert out.receipt is not None
    assert out.receipt.total == D("18") and out.receipt.frequency == "monthly"


def test_single_offer_frequency_switch_forces_confirmation():
    once = _offer("once")
    conn = MockConnector(Vertical.PARTS, [once])
    conn.frequency_overrides["widget-18"] = "monthly"
    agent = TransactionalAgent({Vertical.PARTS: conn}, DemoVault(),
                               confirm=lambda offer, gate: False)
    intent = Intent(Vertical.PARTS, "widget", D("50"))
    out = agent.purchase(intent, once)
    assert out.status is Status.DECLINED
    assert any("billing frequency changed since quote" in r for r in out.reasons)
    assert len(conn.orders) == 0


def test_idempotency_keys_include_billing_frequency():
    once = _offer("once")
    monthly = _offer("monthly")
    intent = Intent(Vertical.PARTS, "widget", D("50"), intent_id="intent-fixed")
    assert idempotency_key(intent, once) != idempotency_key(intent, monthly)
    cart_once = Cart(items=(CartItem(offer=once),), cart_id="cart-fixed")
    cart_monthly = Cart(items=(CartItem(offer=monthly),), cart_id="cart-fixed")
    assert cart_idempotency_key(cart_once) != cart_idempotency_key(cart_monthly)
    assert cart_idempotency_key(cart_once) == cart_idempotency_key(
        Cart(items=(CartItem(offer=replace(once)),), cart_id="cart-fixed"))


def test_policy_gate_flags_frequency_change_directly():
    once = _offer("once")
    live = replace(once, frequency="monthly")
    intent = Intent(Vertical.PARTS, "widget", D("50"))
    gate = evaluate(live, intent, PolicyConfig(), D("18"), quoted_frequency="once")
    assert gate.decision is Decision.CONFIRM
    assert any("billing frequency changed since quote (once -> monthly)" in r
               for r in gate.reasons)
    assert any("recurring billing (monthly)" in r for r in gate.reasons)


def test_recurring_offer_without_approver_declines_single_purchase():
    conn = MockConnector(Vertical.PARTS, [_offer("monthly")])
    agent = TransactionalAgent({Vertical.PARTS: conn}, DemoVault())
    intent = Intent(Vertical.PARTS, "widget", D("50"))
    out = agent.purchase(intent, _offer("monthly"))
    assert out.status is Status.DECLINED
    assert len(conn.orders) == 0


def test_missing_billing_information_requires_confirmation():
    quote_json = {"offer_id": "widget-18", "title": "Widget", "unit_price": "18",
                  "in_stock": True}
    live = _offer_from_json(quote_json, Vertical.PARTS, "MockMerchant")
    conn = MockConnector(Vertical.PARTS, [live])
    agent = TransactionalAgent({Vertical.PARTS: conn}, DemoVault(),
                               confirm=lambda offer, gate: False)
    cart = Cart(items=(CartItem(offer=live),), max_total=D("50"))
    out = agent.checkout_cart(cart, quoted_total=D("18"))
    assert out.status is Status.DECLINED
    assert any("billing frequency missing; confirm purchase terms" in r for r in out.reasons)
    assert len(conn.orders) == 0
