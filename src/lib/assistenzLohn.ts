/**
 * Monthly payslips (Lohnabrechnungen) of assistants — pure part (server + browser): types,
 * status, table rows of the PDF. Storage, link, mails: $lib/server/assistenzLohn.ts.
 */
import { fmtChf, fmtStunden, type Betraege, type Monat, type Saetze } from '$lib/assistenz';

/** Row of the payslip table */
export type LohnPosition = {
	text: string;
	zusatz?: string;
	einheit?: string;
	ansatz?: string;
	betrag?: string;
	bold?: boolean;
	/** Empty line before the row */
	abstand?: boolean;
};

export type LohnAbrechnung = {
	id: string;
	personId: string;
	monat: Monat;
	createdAt: string;
	fileName: string;
	/** Amounts at creation (later changes of hours → «neu erstellen») */
	brutto: number;
	netto: number;
	/** Mail with links sent */
	sentAt?: string;
	sentTo?: string;
	/** Confirmed by the assistant («ist korrekt»), final */
	bestaetigtAt?: string;
	/** Last discrepancy reported by the assistant */
	beanstandetAt?: string;
	beanstandung?: string;
};

export type LohnStatus = 'erstellt' | 'gesendet' | 'bestaetigt' | 'beanstandet';

export function lohnStatus(a: LohnAbrechnung): LohnStatus {
	if (a.bestaetigtAt) return 'bestaetigt';
	if (a.beanstandetAt) return 'beanstandet';
	return a.sentAt ? 'gesendet' : 'erstellt';
}

export const LOHN_STATUS_LABEL: Record<LohnStatus, string> = {
	erstellt: 'Erstellt, nicht gesendet',
	gesendet: 'Gesendet, offen',
	bestaetigt: 'Bestätigt',
	beanstandet: 'Unstimmigkeit gemeldet'
};

/**
 * What is still to do for the payslip of a person with hours: «erstellen» (none yet or amounts
 * changed since, i.e. hours edited — create and send) or «senden» (created, unchanged, not sent
 * although the person has an e-mail address — send only); null = nothing
 */
export function lohnAktion(
	a: LohnAbrechnung | undefined,
	z: { brutto: number; netto: number; person: { email?: string } }
): 'erstellen' | 'senden' | null {
	if (!a || a.netto !== z.netto || a.brutto !== z.brutto) return 'erstellen';
	return !a.sentAt && z.person.email ? 'senden' : null;
}

/** A payslip can only be created once the month is over */
export const monatAbgeschlossen = (monat: Monat, heute = new Date()) =>
	monat < heute.toISOString().slice(0, 7);

const prozent = (n: number) =>
	`${new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(n)}%`;

/** Long names on the payslip for the short deduction names of the rates */
const ABZUG_TEXT: Record<string, string> = { ALV: 'Arbeitslosenversicherung (ALV)' };

/** Table rows of the payslip (without net wage) from the amounts of a person */
export function lohnPositionen(b: Betraege, saetze: Saetze, ferienProzent: number): LohnPosition[] {
	const rows: LohnPosition[] = [];
	if (b.tag > 0) {
		rows.push({
			text: 'Stundenlohn',
			einheit: `${fmtStunden(b.tag)} x`,
			ansatz: fmtChf(saetze.tag),
			betrag: fmtChf(b.taglohn)
		});
	}
	if (b.nacht > 0) {
		rows.push({
			text: 'Nachtpauschale',
			einheit: `${fmtStunden(b.nacht)} x`,
			ansatz: fmtChf(saetze.nacht),
			betrag: fmtChf(b.nachtlohn)
		});
	}
	if (b.ferien > 0) {
		rows.push({
			text: 'Ferienentschädigung',
			einheit: prozent(ferienProzent),
			betrag: fmtChf(b.ferien)
		});
	}
	rows.push(
		{ text: 'Bruttolohn', betrag: fmtChf(b.brutto), bold: true, abstand: true },
		{ text: 'AHV-Lohn', betrag: fmtChf(b.brutto), bold: true },
		{ text: 'Abzüge', bold: true, abstand: true }
	);
	for (const a of saetze.abzuege) {
		if (!a.prozent) continue;
		rows.push({
			text: ABZUG_TEXT[a.name] ?? a.name,
			einheit: prozent(a.prozent),
			ansatz: fmtChf(b.brutto),
			betrag: fmtChf(b.abzuege[a.name] ?? 0)
		});
	}
	rows.push({ text: 'Total Abzüge', betrag: fmtChf(b.abzuegeTotal), bold: true });
	return rows;
}
