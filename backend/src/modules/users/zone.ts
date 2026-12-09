import { Zone } from '../../database/entities';

/** Khoá từ S15 trở đi trực ở Hoà Lạc (đổi bằng biến môi trường HOA_LAC_FROM_COHORT) */
export const zoneForCohort = (cohort: string | null | undefined): Zone | null => {
  const n = cohort ? Number(cohort.replace(/\D/g, '')) : NaN;
  if (!Number.isFinite(n)) return null;
  return n >= Number(process.env.HOA_LAC_FROM_COHORT ?? 15) ? Zone.HOA_LAC : Zone.CITY;
};
