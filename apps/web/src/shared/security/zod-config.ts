import { z } from 'zod';

// Zod 4 probes `new Function('')` to enable JIT; under `require-trusted-types-for 'script'` that probe
// raises a securitypolicyviolation. JIT is an optimisation only, so turn it off.
z.config({ jitless: true });
