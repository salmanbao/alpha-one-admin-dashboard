import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_EXTERNAL_PROVIDERS,
  DEFAULT_RISE_TREASURY_STATE,
  DEFAULT_WEBHOOK_DIAGNOSTICS,
  INTEGRATION_DOMAINS,
  applyRiseInviteAction,
  computeWebhookHmacSeal,
  evaluatePreCheckoutRisk,
  evaluateSoftDeclineCascade,
  interpolateS2SPostbackUrl,
  maskVaultSecret,
  replayWebhookEventState,
  resolveSmartPayoutRail,
  verifyWebhookHmacSignature,
} from "./external-integrations";

test("external integrations catalog covers all 10 industry domains including Riseworks, BridgerPay, DocuSign, and Ethoca/Verifi", () => {
  assert.equal(INTEGRATION_DOMAINS.length, 10);
  const domainsPresent = new Set(DEFAULT_EXTERNAL_PROVIDERS.map((p) => p.domain));
  for (const domain of INTEGRATION_DOMAINS) {
    assert.ok(domainsPresent.has(domain.id), `Missing provider for domain ${domain.id}`);
  }
  assert.ok(DEFAULT_EXTERNAL_PROVIDERS.some((p) => p.id === "riseworks"));
  assert.ok(DEFAULT_EXTERNAL_PROVIDERS.some((p) => p.id === "bridgerpay"));
  assert.ok(DEFAULT_EXTERNAL_PROVIDERS.some((p) => p.id === "docusign"));
  assert.ok(DEFAULT_EXTERNAL_PROVIDERS.some((p) => p.id === "ethoca_verifi"));
  assert.equal(maskVaultSecret("sk_live_987654321ABCD"), "••••••••ABCD");
});

test("webhook HMAC signature verification and DLQ replay transition cleanly", () => {
  const payload = JSON.stringify({ event: "envelope.completed", accountId: "ACC-90210" });
  const secret = "whsec_docusign_prod_2026";
  const seal = computeWebhookHmacSeal(payload, secret);

  assert.equal(verifyWebhookHmacSignature(payload, secret, seal).valid, true);
  assert.equal(verifyWebhookHmacSignature(payload, secret, "sha256=tampered").valid, false);

  const replayed = replayWebhookEventState(
    DEFAULT_WEBHOOK_DIAGNOSTICS,
    "WH-DLQ-9406",
    "2026-12-17T09:30:00.000Z",
  );
  const target = replayed.find((e) => e.id === "WH-DLQ-9406");
  assert.equal(target?.status, "replayed");
  assert.equal(target?.hmacStatus, "pass");
  assert.equal(target?.httpCode, 200);
});

test("Riseworks smart payout routing, onboarding, batch dispatch, and rail fallback update treasury accurately", () => {
  assert.equal(resolveSmartPayoutRail(750, 1000), "usdc_confirmo");
  assert.equal(resolveSmartPayoutRail(2500, 1000), "riseworks");

  const onboarded = applyRiseInviteAction(
    DEFAULT_RISE_TREASURY_STATE,
    "RIS-INV-7721",
    "mark_onboarded",
  );
  const inv = onboarded.invites.find((i) => i.id === "RIS-INV-7721");
  assert.equal(inv?.stage, "contractor_onboarded");
  assert.ok(inv?.riseId?.startsWith("RISE-ID-"));

  const dispatched = applyRiseInviteAction(onboarded, "RIS-INV-7721", "dispatch_batch");
  assert.equal(
    dispatched.escrowBalanceUsd,
    DEFAULT_RISE_TREASURY_STATE.escrowBalanceUsd - 4250,
  );
  assert.equal(dispatched.invites.find((i) => i.id === "RIS-INV-7721")?.stage, "settled");

  const switched = applyRiseInviteAction(
    DEFAULT_RISE_TREASURY_STATE,
    "RIS-INV-7721",
    "switch_to_wise",
  );
  assert.equal(switched.invites.find((i) => i.id === "RIS-INV-7721")?.rail, "wise");
});

test("SEON pre-checkout risk, soft-decline cascading, and S2S postback macro interpolation", () => {
  assert.equal(evaluatePreCheckoutRisk(25).action, "allow");
  assert.equal(evaluatePreCheckoutRisk(60).action, "force_3ds2_kyc");
  assert.equal(evaluatePreCheckoutRisk(88).action, "block_checkout");

  const soft = evaluateSoftDeclineCascade({
    declineCode: "do_not_honor",
    cascadeEnabled: true,
    primaryMidName: "Checkout.com EU",
    fallbackMidName: "Nuvei US",
  });
  assert.equal(soft.shouldCascade, true);
  assert.equal(soft.targetMid, "Nuvei US");

  const hard = evaluateSoftDeclineCascade({
    declineCode: "stolen_card",
    cascadeEnabled: true,
    primaryMidName: "Checkout.com EU",
    fallbackMidName: "Nuvei US",
  });
  assert.equal(hard.shouldCascade, false);

  const postback = interpolateS2SPostbackUrl(
    "https://tracknow.io/pb?cid={click_id}&oid={order_id}&rev={net_revenue}&code={coupon}",
    { click_id: "clk_9981", order_id: "ORD-5021", net_revenue: 549, coupon: "APEX15" },
  );
  assert.equal(
    postback,
    "https://tracknow.io/pb?cid=clk_9981&oid=ORD-5021&rev=549&code=APEX15",
  );
});
