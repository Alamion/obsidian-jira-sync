// One engine owner: experiment callers retain the original raw-source fixture dialect.
import { runGuest as execute } from '../../../../src/settings/mappings/preview/guest.ts';
export { initializeGuest, policy } from '../../../../src/settings/mappings/preview/guest.ts';
export async function runGuest(request) {
	const result = await execute(request);
	return { ...result, message: result.diagnostic };
}
