import { cache } from 'react';

import { fetchAllPages } from './wiki';

// Share one permission-scoped list within the current server render only.
export const pageDirectory = cache(fetchAllPages);
