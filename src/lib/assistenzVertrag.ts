/**
 * Employment contract of assistants: template with placeholders (editable in the admin,
 * «Personen & Sätze» › Arbeitsvertrag), employer data, contract details per person.
 * Pure — used by the admin pages and the server (PDF: src/lib/server/assistenzVertrag.ts).
 *
 * Template markup (one element per line):
 *   # Title            centered, large
 *   ^ Text / ^^ Text   centered / centered bold
 *   ## Heading         section heading
 *   [x] Text / [ ] Text  checkbox
 *   | a | b | c |      table row (first row of a table in bold)
 *   [Unterschriften]   signature lines
 *   empty line         space; other lines = paragraphs
 */
import {
	datumCh,
	ferienProzent,
	saetzeFuer,
	type AssistenzConfig,
	type Person
} from '$lib/assistenz';

export type Arbeitgeber = {
	name?: string;
	adresse?: string;
	plz?: string;
	ort?: string;
	/** YYYY-MM-DD */
	geburtsdatum?: string;
	heimatort?: string;
	/** Stored encrypted (assistenzCrypto.ts) */
	ahvNr?: string;
};

export const ARBEITGEBER_FELDER = [
	{ key: 'name', label: 'Vor- und Nachname' },
	{ key: 'adresse', label: 'Adresse' },
	{ key: 'plz', label: 'PLZ' },
	{ key: 'ort', label: 'Ort' },
	{ key: 'geburtsdatum', label: 'Geburtsdatum' },
	{ key: 'heimatort', label: 'Nationalität / Heimatort' },
	{ key: 'ahvNr', label: 'AHV-Nr.' }
] as const satisfies readonly { key: keyof Arbeitgeber; label: string }[];

/** Contract details per person (entered when adopting an application or on the person page) */
export type VertragAngaben = {
	/** YYYY-MM-DD */
	beginn: string;
	probezeit: string;
	arbeitszeitTag: string;
	naechte: string;
};

export const VERTRAG_DEFAULTS: Omit<VertragAngaben, 'beginn'> = {
	probezeit: '1 Monat',
	arbeitszeitTag: '1-5 Stunden pro Woche',
	naechte: '1-5'
};

export const VERTRAG_FELDER = [
	{ key: 'beginn', label: 'Beginn', type: 'date' },
	{ key: 'probezeit', label: 'Probezeit', type: 'text' },
	{ key: 'arbeitszeitTag', label: 'Arbeitszeit Tag', type: 'text' },
	{ key: 'naechte', label: 'Anzahl Nächte', type: 'text' }
] as const satisfies readonly { key: keyof VertragAngaben; label: string; type: string }[];

/** Placeholders of the template (help text in the admin) */
export const VERTRAG_PLATZHALTER = [
	'Anrede',
	'Vorname',
	'Nachname',
	'Adresse',
	'PLZ',
	'Ort',
	'Geburtsdatum',
	'Zivilstand',
	'Nationalität',
	'AHV-Nr.',
	'IBAN',
	'Anstellung',
	'Arbeitgeber Name',
	'Arbeitgeber Adresse',
	'Arbeitgeber PLZ',
	'Arbeitgeber Ort',
	'Arbeitgeber Geburtsdatum',
	'Arbeitgeber Heimatort',
	'Arbeitgeber AHV-Nr.',
	'Beginn',
	'Probezeit',
	'Arbeitszeit Tag',
	'Nächte',
	'Stundenlohn',
	'Nachtpauschale',
	'Ferienzuschlag',
	'Datum'
] as const;

const chf = (n?: number) => (typeof n === 'number' ? n.toFixed(2) : '');

/** Values of all placeholders for one contract */
export function vertragTokens(
	person: Person,
	arbeitgeber: Arbeitgeber,
	angaben: VertragAngaben,
	config: AssistenzConfig,
	heute = new Date().toISOString().slice(0, 10)
): Record<string, string> {
	const saetze = saetzeFuer(config, angaben.beginn.slice(0, 7));
	const adresse = [person.adresse, person.adresszusatz].filter(Boolean).join(', ');
	return {
		Anrede: person.anrede ?? '',
		Vorname: person.vorname ?? '',
		Nachname: person.nachname ?? '',
		Adresse: adresse,
		PLZ: person.plz ?? '',
		Ort: person.ort ?? '',
		Geburtsdatum: datumCh(person.geburtsdatum),
		Zivilstand: person.zivilstand ?? '',
		Nationalität: person.nationalitaet ?? '',
		'AHV-Nr.': person.ahvNr ?? '',
		IBAN: person.bank ?? '',
		Anstellung: person.anstellung ?? '',
		'Arbeitgeber Name': arbeitgeber.name ?? '',
		'Arbeitgeber Adresse': arbeitgeber.adresse ?? '',
		'Arbeitgeber PLZ': arbeitgeber.plz ?? '',
		'Arbeitgeber Ort': arbeitgeber.ort ?? '',
		'Arbeitgeber Geburtsdatum': datumCh(arbeitgeber.geburtsdatum),
		'Arbeitgeber Heimatort': arbeitgeber.heimatort ?? '',
		'Arbeitgeber AHV-Nr.': arbeitgeber.ahvNr ?? '',
		Beginn: datumCh(angaben.beginn),
		Probezeit: angaben.probezeit,
		'Arbeitszeit Tag': angaben.arbeitszeitTag,
		Nächte: angaben.naechte,
		Stundenlohn: chf(saetze?.tag),
		Nachtpauschale: chf(saetze?.nacht),
		Ferienzuschlag: String(ferienProzent(person, saetze)),
		Datum: datumCh(heute)
	};
}

/** Replaces {{Placeholder}}; empty or unknown → «____» (visible gap to fill in by hand) */
export const fillVorlage = (text: string, tokens: Record<string, string>) =>
	text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, name: string) => tokens[name] || '____');

/** Placeholders in a template that do not exist (typos) */
export const unbekanntePlatzhalter = (text: string) =>
	[...text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)]
		.map((m) => m[1])
		.filter((name) => !(VERTRAG_PLATZHALTER as readonly string[]).includes(name));

/** Standard template (from the contract template of the Assistenzbeitrag, IV) */
export const DEFAULT_VERTRAG = `# Arbeitsvertrag
^ Zwischen

^^ der Assistenzperson
^ {{Vorname}} {{Nachname}}
^ {{Adresse}}, {{PLZ}} {{Ort}}
^ {{Geburtsdatum}}
^ {{Zivilstand}}
^ {{Nationalität}}
^ {{AHV-Nr.}}

^ und
^^ der arbeitgebenden Person
^ {{Arbeitgeber Name}}
^ {{Arbeitgeber Adresse}}, {{Arbeitgeber PLZ}} {{Arbeitgeber Ort}}
^ {{Arbeitgeber Geburtsdatum}}
^ {{Arbeitgeber Heimatort}}
^ {{Arbeitgeber AHV-Nr.}}

## 1. Funktion
Die Assistenzperson wird von der arbeitgebenden Person zu den untenstehenden Bedingungen angestellt und erbringt Leistungen in folgenden Bereichen:
[x] alltäglichen Lebensverrichtungen
[x] Haushaltführung
[x] gesellschaftlicher Teilhabe und Freizeitgestaltung
[x] weitere Aufgaben

## 2. Beginn und Dauer des Arbeitsverhältnisses
Das Arbeitsverhältnis beginnt am {{Beginn}}. Das Arbeitsverhältnis ist unbefristet.

## 3. Probezeit
Die Probezeit dauert {{Probezeit}}. In der Probezeit kann das Arbeitsverhältnis von beiden Parteien unter Einhaltung einer Kündigungsfrist von 7 Tagen gekündigt werden.

## 4. Arbeitszeit
Die übliche Arbeitszeit am Tag beträgt {{Arbeitszeit Tag}}. Die aktive Arbeitszeit pro Nacht beträgt durchschnittlich 1 Stunde und wird an {{Nächte}} Nächten geleistet. Während der Nacht hält sich die Assistenzperson auf Abruf verfügbar oder ist in den Räumlichkeiten der arbeitgebenden Person anwesend. Die Zeit, während der sich die Assistenzperson im Haushalt der arbeitgebenden Person aufhält, ohne dass ein aktiver Arbeitseinsatz erfolgt, gilt als Präsenzzeit und wird bei der Berechnung der Arbeitszeit nicht berücksichtigt.
Bei Bedarf leistet die Assistenzperson Überstundenarbeit, welche gemäss Punkt 7 «Lohn» entlohnt werden. Die wöchentliche Höchstarbeitszeit (inklusiv Nacht- und Überstunden) beträgt 50 Stunden.
Zur Arbeit einer Assistenzperson gehören kurzfristige Änderungen der Assistenzzeit aufgrund von unvorhergesehenen und nicht anderweitig zu erfüllenden Bedürfnissen unweigerlich mit dazu. Die Vertragsparteien verpflichten sich, in enger Kooperation und gegenseitiger Rücksichtnahme jeweils für beide Seiten tragbare Lösungen anzustreben. Sonn- und Feiertage sowie übliche freie Stunden und Tage begründen keinen Anspruch auf einen Lohnausgleich. Die Arbeit kann auch an gesetzlichen und lokalen Feiertagen stattfinden.

## 5. Arbeitsort
Die Assistenzperson erbringt die vertraglich vereinbarten Leistungen in erster Linie am Wohnort der arbeitgebenden Person.

## 6. Sorgfalts- und Schweigepflicht
Die Assistenzperson geht der Arbeit mit Sorgfalt nach und trägt Sorge zur ihr zur Verfügung gestellten Infrastruktur. Sie ist zur Geheimhaltung über jegliche Informationen verpflichtet, in deren Kenntnis sie während der Arbeitsausübung gelangt. Insbesondere wahrt die Assistenzperson Informationen zur Gesundheit und zur Privatsphäre der arbeitgebenden Person. Die Schweigepflicht bleibt auch nach Beendigung des Arbeitsverhältnisses bestehen.

## 7. Lohn
Die Assistenzperson erhält brutto einen Stundenlohn von CHF {{Stundenlohn}} zzgl. {{Ferienzuschlag}} % Ferienzuschlag. Nachts geleistete Stunden werden mit einer Pauschale von brutto CHF {{Nachtpauschale}} zzgl. {{Ferienzuschlag}} % Ferienzuschlag vergütet. In der Pauschale ist sowohl die aktive Arbeitszeit als auch die Pikett- und Präsenzzeit in der Nacht abgegolten. Es werden keine Gratifikation, 13. Monatslohn oder Prämien ausbezahlt. Geleistete Überstunden sowie aktive Arbeitsstunden in der Nacht werden nicht mit einem Zuschlag entlöhnt. Die mit der Arbeit unmittelbar verbundenen Auslagen der Assistenzperson werden vergütet. Der Lohn wird spätestens Mitte des Folgemonats auf folgendes Bank- oder Postkonto überwiesen:
{{IBAN}}

Die Sozialversicherungsbeiträge werden wie folgt aufgeteilt:
| | Arbeitgebende Person | Assistenzperson | Versicherung |
| AHV/IV/EO/ALV | 50 % | 50 % | |
| Berufsunfall (BU) | 100 % | | Solida |
| Nichtberufsunfall (NBU) | 100 % | – | Solida |
| Berufliche Vorsorge (BV) | – | – | |
| Krankentaggeld (KTG) | – | – | |

## 8. Ferien
Die Assistenzperson hat Anspruch auf 4 Wochen bezahlte Ferien im Jahr. Die Bezahlung erfolgt mit einem Zuschlag von {{Ferienzuschlag}} % auf den monatlichen Bruttostundenlohn. Für nicht vollständige Arbeitsjahre werden die Ferien anteilsmässig verkürzt. Die Ferienzeiten werden in Absprache mit der arbeitgebenden Person festgelegt.

## 9. Auflösung des Arbeitsverhältnisses
Das Arbeitsverhältnis kann von beiden Parteien auf Ende eines Monats unter Einhaltung einer Kündigungsfrist von einem Monat im ersten Dienstjahr und von zwei Monaten ab dem zweiten Dienstjahr mittels eingeschriebenen Briefs gekündigt werden. Vorbehalten sind die in Art. 336c OR genannten Zeiträume.

## 10. Fortzahlung des Lohnes bei Verhinderung der Assistenzperson
Die Assistenzperson benachrichtigt die arbeitgebende Person im Verhinderungsfalle umgehend. Bei einer Abwesenheit von mehr als 3 Tagen ist der arbeitgebenden Person ein Arztzeugnis einzureichen. Bei häufigen Abwesenheiten kann die arbeitgebende Person ein Arztzeugnis ab dem ersten Krankheitstag verlangen. Im Falle von Krankheit der Assistenzperson erfolgt die Lohnfortzahlung gemäss Art. 324a OR. Die Dauer der Lohnfortzahlung richtet sich nach der Berner Skala. Es ist keine Krankentaggeldversicherung vorgesehen. Im Falle von Unfall oder Mutterschaft erfolgt die Lohnfortzahlung gemäss Art. 324a OR und den Bestimmungen der zuständigen Versicherungen.
Für die Berechnung der Lohnfortzahlung wird auf dem Durchschnitt der in den letzten 12 Monaten tatsächlich geleisteten Arbeitsstunden abgestützt, es sei denn es haben sich zwischenzeitlich wesentliche Änderungen der Arbeitszeit ergeben.

## 11. Fortzahlung des Lohns bei Verhinderung der arbeitgebenden Person
Kann die Assistenzperson die bereits vereinbarten Leistungen nicht erbringen, weil die arbeitgebende Person abwesend ist (z.B. aufgrund eines Spitalaufenthalts), hat die Assistenzperson Anspruch auf den Lohn. Sie kann während dieser Zeit Hilfeleistung am Domizil der arbeitgebenden Person oder im Spital erbringen.
Bei einem unvorhersehbaren Heimeintritt wird der Lohn während höchstens 3 Monaten fortgezahlt. Für die Berechnung der Lohnfortzahlung wird auf dem Durchschnitt der in den letzten 12 Monaten tatsächlich geleisteten Arbeitsstunden abgestützt, es sei denn es haben sich zwischenzeitlich wesentliche Änderungen der Arbeitszeit ergeben.

## 12. Tod der arbeitgebenden Person
Gemäss Art. 338a Abs. 2 OR erlischt das Arbeitsverhältnis mit dem Tod der arbeitgebenden Person, spätestens jedoch zum unter Punkt 9 des vorliegenden Vertrags genannten Zeitpunkt.

## 13. Vertragsänderungen
Jegliche Änderung des vorliegenden Vertrags erfordert die schriftliche Zustimmung beider Parteien.

## 14. Anwendbares Recht
Sofern im vorliegenden Vertrag nichts anderes vereinbart wurde, gelten die Bestimmungen des Schweizerischen Obligationenrechts. Der Normalarbeitsvertrag des Kantons Zürich für Arbeitnehmerinnen und Arbeitnehmer in der Hauswirtschaft ist nicht anwendbar. Bei Streitigkeiten zum vorliegenden Vertrag ist ausschliesslich schweizerisches Recht anwendbar.

Der vorliegende Arbeitsvertrag liegt in zweifacher Ausführung vor. Auf Wunsch der Invalidenversicherung, des Kantons oder eines anderen Versicherers kann die arbeitgebende Person ihnen eine Kopie zukommen lassen.

Ort, Datum: {{Arbeitgeber Ort}}, {{Datum}}
[Unterschriften]
`;
