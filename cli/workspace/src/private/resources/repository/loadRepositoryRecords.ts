import { createRecordsDocument } from '@art-js/records';
import type { FSRecordFile } from '@art-lib/fs-records';
import { createGenericOperation } from '@art-lib/operations';

import type { WorkspaceContext } from '../../context/createWorkspaceContext.js';
import type { RepositoryRecord } from '../types.js';

export async function loadRepositoryRecords(ctx: WorkspaceContext): Promise<RepositoryRecord[]> {
	const searchPath = ctx.config.root.path;
	ctx.operations.log(createGenericOperation('load-repository-records', searchPath));

	const recordFiles: FSRecordFile[] = await ctx.fsRecords.discoverRecordFiles();
	const documentRecords = createRecordsDocument<FSRecordFile>({
		codec: ctx.codec,
		createContentSource: (file: FSRecordFile) => ctx.fsRecords.createContentSource(file),
	});

	const records = await Promise.all(
		recordFiles
			.filter(file => !file.error)
			.map(async file => {
				try {
					const collection = await documentRecords.read(file);
					const extracted = await collection.extract();
					const recordHandle = extracted.find(
						r => typeof r.name === 'string' && r.name.startsWith('Repository:'),
					);
					if (!recordHandle) {
						return null;
					}
					const name = String(recordHandle.name)
						.replace(/^Repository:\s*/, '')
						.trim();
					if (!name) {
						console.warn('repository record with empty name, skipped');
						return null;
					}
					const remote = recordHandle.getFieldText('remote')?.trim() ?? '';
					if (!remote) {
						console.warn(`repository record ${file.filename}: missing remote, using default`);
					}
					const purpose = recordHandle.getFieldText('purpose')?.trim();
					const description = recordHandle.getFieldText('description')?.trim();
					const consumers = recordHandle.getFieldText('consumers')?.trim();
					const record: RepositoryRecord = {
						name,
						remote,
						...(purpose ? { purpose } : {}),
						...(description ? { description } : {}),
						...(consumers ? { consumers } : {}),
					};
					return record;
				} catch {
					return null;
				}
			}),
	);
	return records.filter((record): record is RepositoryRecord => record !== null);
}
