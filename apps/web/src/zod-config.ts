import { z } from 'zod';
// Skip zod's new Function() probe: the hosted Content Security Policy refuses eval anyway.
z.config({ jitless: true });
