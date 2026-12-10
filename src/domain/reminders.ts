import { lawFor } from '../law/states';
import { editionLabel, fmtDate, money } from './format';
import type { UnpaidGroup } from './sales';
import { daysOverdue, owed } from './sales';
import type { Settings } from './settings';
import { addDays, today } from './util';

export type Tone = 'friendly' | 'follow-up' | 'firm';

export const TONE_LABEL: Record<Tone, string> = {
  friendly: 'Friendly nudge',
  'follow-up': 'Gentle follow-up',
  firm: 'Firm but polite',
};

export interface Reminder {
  to: string;
  subject: string;
  body: string;
  tone: Tone;
}

/** Picks a tone from how late the payment is and how often we've asked. */
export function suggestTone(group: UnpaidGroup, on = today()): Tone {
  const reminders = Math.max(0, ...group.sales.map((s) => s.reminderCount));
  const overdue = Math.max(0, ...group.sales.map((s) => daysOverdue(s, on)));
  if (overdue >= 45 || reminders >= 2) return 'firm';
  if (overdue >= 14 || reminders >= 1) return 'follow-up';
  return 'friendly';
}

function firstName(name: string | null | undefined): string {
  const n = (name ?? '').trim().split(/\s+/)[0];
  return n || 'there';
}

function signature(s: Settings): string {
  const contact = [s.email, s.phone].filter(Boolean).join(' · ');
  return [s.artistName || 'Your artist', s.studioName, contact, s.website]
    .filter(Boolean)
    .join('\n');
}

export function composeReminder(
  group: UnpaidGroup,
  settings: Settings,
  tone: Tone = suggestTone(group),
  on = today(),
): Reminder {
  const cur = settings.currency;
  const isGallery = Boolean(group.locationId);
  const lines = group.sales.map((s) => {
    const ed = editionLabel(s.editionNo, s.isAp, s.editionSize, s.apCount);
    const title = `“${s.title}”${ed ? ` (${ed})` : ''}`;
    const due = s.dueDate ? `, due ${fmtDate(s.dueDate)}` : '';
    const share = isGallery ? 'my share' : 'balance';
    return `  • ${title}, ${s.inventoryNo} — sold ${fmtDate(s.saleDate)}${due} — ${share} ${money(owed(s), cur, true)}`;
  });
  const count = group.sales.length;
  const total = money(group.total, cur, true);
  const sold = count === 1 ? 'sale' : 'sales';
  const consignmentNumbers = [
    ...new Set(group.sales.map((s) => s.consignmentNumber).filter(Boolean)),
  ];
  const maxOverdue = Math.max(0, ...group.sales.map((s) => daysOverdue(s, on)));
  const lastAsked = group.sales
    .map((s) => s.lastReminderAt)
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1);
  const hello = `Hi ${firstName(group.contact)},`;
  const where = isGallery ? ` at ${group.locationName}` : '';
  const payBy = fmtDate(addDays(on, 10), true);

  let subject: string;
  let body: string[];
  if (tone === 'friendly') {
    subject = isGallery
      ? `A quick note about payment for my recent ${sold}`
      : `Invoice reminder: ${total}`;
    body = [
      hello,
      '',
      isGallery
        ? `I hope all is well${where}! Thank you again for finding a home for my work — it really means a lot.`
        : 'I hope you are enjoying the work! Thank you again for your purchase.',
      '',
      `I’m bringing my records up to date and noticed that payment for the following ${sold} hasn’t reached me yet:`,
      '',
      ...lines,
      '',
      `Total: ${total}`,
      '',
      'If it’s already on its way, please ignore this note — and thank you! Otherwise, could you let me know when I can expect it?',
    ];
  } else if (tone === 'follow-up') {
    subject = `Following up: ${total} for ${count === 1 ? `“${group.sales[0]!.title}”` : `${count} sold works`}`;
    body = [
      hello,
      '',
      lastAsked
        ? `I wanted to follow up on my note from ${fmtDate(lastAsked, true)} about payment for the ${sold} below.`
        : `I wanted to follow up about payment for the ${sold} below.`,
      '',
      ...lines,
      '',
      `Total outstanding: ${total}${maxOverdue ? ` (${maxOverdue} days past due)` : ''}`,
      '',
      `I know things get busy. Could you let me know when the payment will be sent, ideally by ${payBy}? If something has come up, I’m happy to talk it through.`,
    ];
  } else {
    const first = group.sales[0];
    const law = isGallery
      ? lawFor(first?.consignmentRegion ?? first?.locationRegion ?? settings.region)
      : undefined;
    subject = `Payment overdue: ${total}${consignmentNumbers.length ? ` (consignment ${consignmentNumbers.join(', ')})` : ''}`;
    body = [
      hello,
      '',
      `I’m writing again about payment for the ${sold} below, which ${count === 1 ? 'is' : 'are'} now ${maxOverdue || 'well'} days past the payment date${consignmentNumbers.length ? ` in our consignment agreement (${consignmentNumbers.join(', ')})` : ''}.`,
      '',
      ...lines,
      '',
      `Total outstanding: ${total}`,
      '',
      ...(law && law.trustProceeds
        ? [
            `As you know, under ${law.citation} the proceeds from selling consigned work are held in trust for the artist until the artist is paid.`,
            '',
          ]
        : []),
      `Please arrange payment by ${payBy}, or reply to let me know the date it will be sent. I value working with you and would like to settle this simply.`,
    ];
  }
  body.push('', 'Many thanks,', signature(settings));
  return { to: group.email ?? '', subject, body: body.join('\n'), tone };
}

export function mailtoUrl(r: Pick<Reminder, 'to' | 'subject' | 'body'>): string {
  const enc = (s: string) => encodeURIComponent(s).replace(/%20/g, '%20');
  return `mailto:${encodeURIComponent(r.to).replace(/%40/g, '@')}?subject=${enc(r.subject)}&body=${enc(r.body.replace(/\n/g, '\r\n'))}`;
}
