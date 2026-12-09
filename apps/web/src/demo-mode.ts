// Build-time presentation flag for the isolated candidate. Server permissions
// remain authoritative regardless of which frontend is used.
export const candidateDemo = import.meta.env.VITE_WAREHOUSE_DEMO === '1';
