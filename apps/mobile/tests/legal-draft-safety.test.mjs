import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const appLegal = readFileSync(new URL("../src/LegalDocumentSheet.tsx", import.meta.url), "utf8");
const website = readFileSync(new URL("../../website/src/App.tsx", import.meta.url), "utf8");
const webContact = website.slice(website.indexOf("function Contact()"), website.indexOf("function AccountDeletion()"));
const webTerms = website.slice(website.indexOf('if (kind === "terms")'), website.indexOf('return <><PageHero eyebrow="Draft | not yet approved" title="Refund information'));
const appTerms = appLegal.slice(appLegal.indexOf("terms: {"), appLegal.indexOf("privacy: {"));

test("legal revisions stay drafts, preserve rights and UOkay's own obligations", () => {
  assert.match(appLegal, /Local development draft · Not approved for public use/);
  assert.match(appLegal, /LOCAL DRAFT/);
  assert.match(appLegal, /not ready for production onboarding/);
  assert.match(webTerms, /Draft \| not yet approved/);
  assert.match(webTerms, /<ReviewBanner/);
  for (const terms of [appTerms, webTerms]) {
    assert.match(terms, /Sharing your phone number/);
    assert.match(terms, /Do not pressure anyone/);
    assert.match(terms, /express permission/);
    assert.match(terms, /one-time codes/);
    assert.match(terms, /To the extent permitted by law/);
    assert.match(terms, /own safety, privacy, or legal obligations/);
    assert.match(terms, /non-waivable statutory rights or remedies/);
    assert.doesNotMatch(terms, /not liable for (?:any|all)|solely at your own risk|waive (?:all|any) rights/i);
  }
  const publicNav = website.slice(website.indexOf("function Header("), website.indexOf("function Home("));
  assert.doesNotMatch(publicNav, /href="\/(?:terms|privacy|community-guidelines|refunds)"/);
});

test("both drafts clearly distinguish call metadata, recording consent and complaints", () => {
  for (const doc of [appLegal, website]) {
    assert.match(doc, /prior, informed and voluntary consent/);
    assert.match(doc, /not recording consent/);
    assert.match(doc, /Call recording is not enabled/);
    assert.match(doc, /call lifecycle metadata/i);
    assert.match(doc, /participant identifiers/i);
    assert.match(doc, /privacy,? or support complaints/);
    assert.match(doc, /local emergency services/);
  }
  assert.match(appTerms, /report or block an account/);
  assert.match(webTerms, /href="\/contact"/);
  assert.match(webTerms, /operator’s legal name and contact details/);
});

test("Contact supports real existing inquiry endpoint without invented contact details or payment secrets", () => {
  assert.match(webContact, /\$\{apiOrigin\}\/public\/contact-inquiries/);
  assert.match(webContact, /if \(!response.ok\) throw new Error/);
  assert.match(webContact, /Your message was received/);
  assert.match(webContact, /Safety and privacy complaints/);
  assert.match(webContact, /Never send passwords, one-time codes, payment card details/);
  assert.match(webContact, /supportEmail \? <a className="support-email" href=\{\`mailto:\$\{supportEmail\}\`\}/);
  assert.match(webContact, /A direct support email has not been published yet/);
  assert.doesNotMatch(webContact, /<code>VITE_SUPPORT_EMAIL<\/code>/);
  assert.match(webContact, /href="\/account-deletion"/);
  assert.match(webContact, /This form is not an emergency service/);
});
