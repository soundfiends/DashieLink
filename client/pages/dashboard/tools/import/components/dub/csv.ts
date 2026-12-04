/**
 * DashieLink: read a large CSV file row by row without loading it all.
 *
 * Handles quoted fields (with commas, quotes and line breaks inside) and a
 * UTF-8 byte-order mark. Reports progress in bytes.
 */

export interface CsvProgress {
	bytesRead: number;
	totalBytes: number;
}

/**
 * Yields rows (arrays of cells) from a CSV file.
 *
 * @param file     The file.
 * @param progress Called as bytes are read.
 */
export async function* readCsvRows(
	file: File,
	progress?: (state: CsvProgress) => void
): AsyncGenerator<string[]> {
	const reader = file.stream().getReader();
	const decoder = new TextDecoder("utf-8");
	let bytesRead = 0;
	let row: string[] = [];
	let cell = "";
	let inQuotes = false;
	let pendingQuote = false; // saw a quote inside a quoted cell; next char decides
	let first = true;
	let lastWasCR = false;

	for (;;) {
		const { value, done } = await reader.read();
		let text = done
			? decoder.decode()
			: decoder.decode(value, { stream: true });
		if (value) {
			bytesRead += value.byteLength;
			progress?.({ bytesRead, totalBytes: file.size });
		}
		if (first && text) {
			if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
			first = false;
		}

		const rows: string[][] = [];
		for (let i = 0; i < text.length; i++) {
			const ch = text[i]!;

			if (pendingQuote) {
				pendingQuote = false;
				if (ch === '"') {
					cell += '"';
					continue;
				}
				inQuotes = false;
			}

			if (inQuotes) {
				if (ch === '"') {
					pendingQuote = true;
				} else {
					cell += ch;
				}
				continue;
			}

			if (ch === '"' && cell === "") {
				inQuotes = true;
			} else if (ch === ",") {
				row.push(cell);
				cell = "";
			} else if (ch === "\n") {
				if (lastWasCR) {
					lastWasCR = false;
					continue;
				}
				row.push(cell);
				rows.push(row);
				row = [];
				cell = "";
			} else if (ch === "\r") {
				row.push(cell);
				rows.push(row);
				row = [];
				cell = "";
				lastWasCR = true;
				continue;
			} else {
				cell += ch;
			}
			lastWasCR = false;
		}

		for (const r of rows) {
			if (r.length > 1 || r[0] !== "") yield r;
		}

		if (done) {
			if (pendingQuote) inQuotes = false;
			if (cell !== "" || row.length) {
				row.push(cell);
				yield row;
			}
			return;
		}
	}
}

/** Lower-case, alphanumeric header key: "Click ID" → "clickid". */
export const headerKey = (value: string): string =>
	value.toLowerCase().replace(/[^a-z0-9]/g, "");
