import { createRecordsDocument } from '@art-js/records';
import { type FSRecordFile, createFSRecordsAdapter } from '@art-lib/fs-records';
import { createArtCodec } from '@art-md/codec';

import type { WorkspaceConfig } from '../../../config/index.js';
import type { ProjectRecord } from '../types.js';

export async function loadProjectRecords(
	config: WorkspaceConfig,
	checkoutPath: string,
): Promise<ProjectRecord[]> {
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
						r => typeof r.name === 'string' && r.name.startsWith('Project:'),
					);
					const name = recordHandle
						? String(recordHandle.name)
								.replace(/^Project:\s*/, '')
								.trim()
						: '';
					if (!recordHandle || !name) {
						console.warn(`project record ${file.filename}: missing name, skipped`);
						return null;
					}
					const path = recordHandle.getFieldText('path')?.trim() || '.';
					const namespaceNames =
						recordHandle
							.getFieldText('namespaces')
							?.split('\n')
							.map(line => line.replace(/^-\s*Namespace:\s*/, '').trim())
							.filter(Boolean) ?? [];
					const record: ProjectRecord = {
						kind: 'project',
						name,
						path,
						namespaceNames,
					};
					return record;
				} catch {
					return null;
				}
			}),
	);
	return records.filter((record): record is ProjectRecord => record !== null);
}
