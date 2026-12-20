import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { activatePrivilegedDevice, unlock, withServer } from './support';

/**
 * Scenario P4, steps 7 and 8 (docs/08-parcours-acceptation.md), through the
 * screens: the plan is tried in the simulator, then the month is billed to the
 * payer, sent, partly rejected, corrected, billed again and paid in part.
 */
test('scenario P4: monthly payer invoice, rejection, rebilling and partial payment', async ({
  browser,
}) => {
  test.setTimeout(5 * 60_000);
  const context = await browser.newContext({ locale: 'fr-FR', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  await activatePrivilegedDevice(page, 'direction');

  // Simulator: an act under plan B, then the same one without a voucher.
  await page.goto('/app/parametres/conventions');
  await unlock(page);
  await page
    .getByRole('listitem')
    .filter({ hasText: 'SEPELA' })
    .getByRole('button', { name: 'Modifier' })
    .click();
  const simulator = page.getByRole('region', { name: 'Simulateur' });
  await simulator.getByLabel('Acte', { exact: true }).selectOption({ index: 1 });
  await simulator.getByLabel('Prix (USD)').fill('12');
  await simulator.getByRole('button', { name: 'Ajouter' }).click();
  await expect(simulator.getByText('Pris en charge', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/p4-simulator.png', fullPage: true });
  await simulator.getByLabel('Bon d’envoi présenté').uncheck();
  await expect(simulator.getByText(/Bon d’envoi à fournir/)).toBeVisible();

  // Generation, then refusal of the same month.
  await page.goto('/app/caisse/tiers');
  await unlock(page);
  await page.getByRole('button', { name: 'Générer la facture' }).click();
  await expect(page.getByText(/Facture FT-\d{4}-00001 générée/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Forfaits mensuels (2)')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Générer la facture' }).click();
  await expect(page.getByText('Ce mois est déjà facturé pour cette convention.')).toBeVisible({
    timeout: 20_000,
  });

  // Documents for the payer.
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Détail CSV' }).click();
  const csvText = readFileSync(await (await csv).path(), 'utf8');
  expect(csvText.startsWith('\uFEFFFacture;Nature;Matricule')).toBe(true);
  expect(csvText).toContain('Kalombo Jean');
  const pdf = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Facture PDF' }).click();
  await (await pdf).saveAs('test-results/p4-payer-invoice.pdf');

  // Sent, then partly rejected by the company.
  await page.getByRole('button', { name: 'Marquer envoyée' }).click();
  await expect(page.getByText(/Envoyée le/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Ce mois est déjà facturé pour cette convention.')).toBeHidden();
  const family = page.getByRole('listitem').filter({ hasText: 'Kalombo Jean' }).last();
  await family.getByRole('button', { name: 'Rejet' }).click();
  await page.getByLabel('Montant rejeté (USD)').fill('25');
  await page.getByLabel('Motif donné par le tiers').fill('Agent en congé sans solde');
  await page.getByRole('button', { name: 'Enregistrer le rejet' }).click();
  await expect(page.getByText(/Rejeté : 25,00/)).toBeVisible({ timeout: 20_000 });

  // Partial payment of the first invoice, then the corrected rejection billed again.
  await page.getByLabel('Montant reçu (USD)').fill('10');
  await page.getByRole('button', { name: 'Enregistrer le règlement' }).click();
  await expect(page.getByText('Réglée en partie')).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Montant corrigé (USD)').fill('20');
  await page
    .getByLabel('Correction apportée ou motif d’abandon')
    .fill('Cinq jours de congé déduits');
  await page.screenshot({ path: 'test-results/p4-payer-invoice.png', fullPage: true });
  await page.getByRole('button', { name: 'Refacturer 1 rejet' }).click();
  await expect(page.getByText('Lignes refacturées (1)')).toBeVisible({ timeout: 20_000 });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/p4-payer-invoices-phone.png', fullPage: true });

  const server = await withServer(async (client) => {
    const invoices = await client.query<{ kind: string; status: string; total: string }>(
      'select kind, status, total from payer_invoice order by number',
    );
    const rejections = await client.query<{ amount: string }>(
      'select amount from payer_claim_rejection',
    );
    const payments = await client.query<{ amount: string }>('select amount from payer_payment');
    return {
      invoices: invoices.rows.map((i) => [i.kind, i.status]),
      rebilled: invoices.rows[1]?.total,
      rejections: rejections.rows.map((r) => r.amount),
      payments: payments.rows.map((p) => p.amount),
    };
  });
  expect(server).toEqual({
    invoices: [
      ['monthly', 'sent'],
      ['rebill', 'issued'],
    ],
    rebilled: '2000',
    rejections: ['2500'],
    payments: ['1000'],
  });
  await context.close();
});
