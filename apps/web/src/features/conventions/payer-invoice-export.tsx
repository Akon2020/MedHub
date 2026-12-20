'use client';

import { PAYER_LINE_KINDS } from '@medhub/domain';
import { DEFAULT_CURRENCIES, formatMoney, printable, toCsv } from '@medhub/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useRuntime } from '@/client/runtime';
import type { InvoiceDetail } from './payer-invoice-types';

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The invoice for the payer: A4 document, and the detail for its spreadsheet. */
export function usePayerInvoiceExport() {
  const t = useTranslations('conventions.payerInvoices');
  const locale = useLocale();
  const format = useFormatter();
  const { identity, catalogs } = useRuntime();

  function downloadCsv({ invoice, lines }: InvoiceDetail) {
    const digits = DEFAULT_CURRENCIES[invoice.currency]?.minorUnit ?? 2;
    const decimal = (n: number) => {
      const text = (n / 10 ** digits).toFixed(digits);
      return locale === 'en' ? text : text.replace('.', ',');
    };
    const header = (
      [
        'number',
        'kind',
        'memberNumber',
        'member',
        'family',
        'date',
        'code',
        'label',
        'quantity',
        'reference',
        'voucher',
        'currency',
        'amount',
      ] as const
    ).map((k) => t(`csvColumns.${k}`));
    const rows = lines.map((l) => [
      invoice.number,
      t(`kinds.${l.kind}`),
      l.memberNumber,
      l.memberName,
      l.familyNumber,
      l.performedOn,
      l.code,
      l.label,
      l.quantity,
      l.reference,
      l.voucherNumber,
      invoice.currency,
      decimal(l.amount),
    ]);
    save(
      new Blob([toCsv(header, rows)], { type: 'text/csv;charset=utf-8' }),
      `${invoice.number}.csv`,
    );
  }

  async function downloadPdf({ invoice, lines, balance }: InvoiceDetail) {
    const { Document, Page, Text, View, StyleSheet, pdf } = await import('@react-pdf/renderer');
    const fmt = (n: number) =>
      printable(
        formatMoney({ amount: n, currency: invoice.currency }, locale === 'en' ? 'en-US' : 'fr-CD'),
      );
    const day = (d: string) =>
      printable(
        format.dateTime(new Date(`${d}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' }),
      );
    const month = printable(
      format.dateTime(new Date(`${invoice.period}-01T12:00:00Z`), {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    );
    const styles = StyleSheet.create({
      page: { padding: 36, paddingBottom: 54, fontFamily: 'Helvetica', fontSize: 9 },
      bold: { fontFamily: 'Helvetica-Bold' },
      title: { fontFamily: 'Helvetica-Bold', fontSize: 14, marginBottom: 2 },
      between: { flexDirection: 'row', justifyContent: 'space-between' },
      block: { marginBottom: 14 },
      group: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        backgroundColor: '#eef4f4',
        padding: 4,
        marginTop: 8,
      },
      row: {
        flexDirection: 'row',
        paddingVertical: 3,
        paddingHorizontal: 4,
        borderBottomWidth: 0.5,
        borderBottomColor: '#cccccc',
      },
      member: { width: '30%', paddingRight: 6 },
      label: { width: '34%', paddingRight: 6 },
      reference: { width: '21%', paddingRight: 6 },
      amount: { width: '15%', textAlign: 'right' },
      small: { fontSize: 7.5, color: '#555555' },
      footer: {
        position: 'absolute',
        bottom: 24,
        left: 36,
        right: 36,
        flexDirection: 'row',
        justifyContent: 'space-between',
        fontSize: 7.5,
        color: '#555555',
      },
    });
    const groups = PAYER_LINE_KINDS.map((kind) => ({
      kind,
      lines: lines.filter((l) => l.kind === kind),
    })).filter((g) => g.lines.length > 0);
    const doc = (
      <Document title={invoice.number} language={locale}>
        <Page size="A4" style={styles.page}>
          <View style={[styles.between, styles.block]}>
            <View>
              <Text style={styles.title}>{identity?.tenantName ?? ''}</Text>
              <Text style={styles.bold}>{t('document', { number: invoice.number })}</Text>
              <Text>{t('documentPeriod', { period: month })}</Text>
              <Text>{invoice.contractName}</Text>
            </View>
            <View style={{ maxWidth: '45%' }}>
              <Text style={styles.bold}>{invoice.payerName}</Text>
              {invoice.payerAddress ? <Text>{invoice.payerAddress}</Text> : null}
              <Text>{t('documentDate', { date: day(invoice.issuedAt.slice(0, 10)) })}</Text>
              {invoice.dueOn ? <Text>{t('documentDue', { date: day(invoice.dueOn) })}</Text> : null}
              {invoice.status === 'voided' ? (
                <Text style={styles.bold}>{t(`status.${invoice.status}`)}</Text>
              ) : null}
            </View>
          </View>
          <View style={[styles.row, styles.bold]} fixed>
            <Text style={styles.member}>{t('csvColumns.member')}</Text>
            <Text style={styles.label}>{t('csvColumns.label')}</Text>
            <Text style={styles.reference}>{t('csvColumns.reference')}</Text>
            <Text style={styles.amount}>{t('csvColumns.amount')}</Text>
          </View>
          {groups.map((g) => (
            <View key={g.kind}>
              <View style={styles.group} minPresenceAhead={30}>
                <Text style={styles.bold}>
                  {t(`kinds.${g.kind}`)} ({g.lines.length})
                </Text>
                <Text style={styles.bold}>{fmt(g.lines.reduce((s, l) => s + l.amount, 0))}</Text>
              </View>
              {g.lines.map((l) => (
                <View key={l.id} style={styles.row} wrap={false}>
                  <View style={styles.member}>
                    <Text>{l.memberName ?? ''}</Text>
                    <Text style={styles.small}>{l.memberNumber ?? ''}</Text>
                  </View>
                  <View style={styles.label}>
                    <Text>
                      {l.label}
                      {l.quantity > 1 ? ` x ${l.quantity}` : ''}
                    </Text>
                    {l.note ? <Text style={styles.small}>{l.note}</Text> : null}
                  </View>
                  <View style={styles.reference}>
                    {l.performedOn ? <Text>{day(l.performedOn)}</Text> : null}
                    {l.reference ? <Text style={styles.small}>{l.reference}</Text> : null}
                    {l.voucherNumber ? (
                      <Text style={styles.small}>{t('voucher', { number: l.voucherNumber })}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.amount}>{fmt(l.amount)}</Text>
                </View>
              ))}
            </View>
          ))}
          <View style={[styles.between, styles.bold, { marginTop: 12, fontSize: 11 }]}>
            <Text>{t('balance.total')}</Text>
            <Text>{fmt(balance.total)}</Text>
          </View>
          {catalogs?.snapshot.legalMentions ? (
            <Text style={[styles.small, { marginTop: 16 }]}>{catalogs.snapshot.legalMentions}</Text>
          ) : null}
          <View style={styles.footer} fixed>
            <Text>{invoice.number}</Text>
            <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
          </View>
        </Page>
      </Document>
    );
    save(await pdf(doc).toBlob(), `${invoice.number}.pdf`);
  }

  return { downloadCsv, downloadPdf };
}
