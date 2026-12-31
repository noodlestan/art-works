import { createRecordsDocument } from '@art-js/records';
import { type FSRecordFile, createFSRecordsAdapter } from '@art-lib/fs-records';
import { createArtCodec } from '@art-md/codec';

import type { WorkspaceConfig } from '../../../config/index.js';
import type { NamespaceRecord } from '../types.js';

export async function loadNamespaceRecords(
	config: WorkspaceConfig,
	checkoutPath: string,
): Promise<NamespaceRecord[]> {
	const adapter = createFSRecordsAdapter({
		basePath: checkoutPath,
		patterns: config.discover.records.paths,
	});
	const recordFiles: FSRecordFile[] = await adapter.discoverRecordFiles();
	const documentRecords = createRecordsDocument<FSRecordFile>({
		codec: createArtCodec({}),
		createContentSource: (file: FSRecordFile) => adapter.createContentSource(file),
	});

	const records = await Promise.all(
		recordFiles
			.filter(file => !file.error)
			.map(async file => {
				try {
					const collection = await documentRecords.read(file);
					const extracted = await collection.extract();
					const recordHandle = extracted.find(
						r => typeof r.name === 'string' && r.name.startsWith('Namespace:'),
					);
					const name = recordHandle
						? String(recordHandle.name)
								.replace(/^Namespace:\s*/, '')
								.trim()
						: '';
					if (!recordHandle || !name) {
						console.warn(`namespace record ${file.filename}: missing name, skipped`);
						return null;
					}
					const path = recordHandle.getFieldText('path')?.trim() || '.';
					const packageNames =
						recordHandle
							.getFieldText('packages')
							?.split('\n')
							.map(line => line.replace(/^-\s*Package:\s*/, '').trim())
							.filter(Boolean) ?? [];
					const record: NamespaceRecord = {
						kind: 'namespace',
						name,
						path,
						packageNames,
					};
					return record;
				} catch {
					return null;
				}
			}),
	);
	return records.filter((record): record is NamespaceRecord => record !== null);
}
