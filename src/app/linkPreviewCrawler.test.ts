import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLinkPreviewHtml, isLinkPreviewCrawler } from "./linkPreviewCrawler";

test("reconoce los robots de vista previa de Meta y WhatsApp", () => {
  assert.equal(isLinkPreviewCrawler("facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"), true);
  assert.equal(isLinkPreviewCrawler("WhatsApp/2.23.20.0 A"), true);
  assert.equal(isLinkPreviewCrawler("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), false);
  assert.equal(isLinkPreviewCrawler(null), false);
});

test("arma la vista previa de MG sin datos de reserva", () => {
  const html = buildLinkPreviewHtml("www.mgbarber.xyz");
  assert.ok(html);
  assert.match(html, /<title>Reservas online<\/title>/);
  assert.match(html, /property="og:title" content="Reservas online"/);
  assert.match(html, /property="og:description" content="Reservá tu corte en menos de un minuto\. Elegí el horario que mejor te quede\."/);
  assert.match(html, /property="og:url" content="https:\/\/mgbarber.xyz"/);
  assert.doesNotMatch(html, /calendar|availability|tenant_mgbarber/i);
});

test("arma la vista previa de Yoni con el título público del host", () => {
  const html = buildLinkPreviewHtml("www.yoni24hs.com");
  assert.ok(html);
  assert.match(html, /Yoni 24\/7 \| Rotisería y delivery/);
  assert.match(html, /property="og:url" content="https:\/\/yoni24hs.com"/);
});

test("no arma vista previa para un host que no es público", () => {
  assert.equal(buildLinkPreviewHtml("localhost:3000"), null);
});
