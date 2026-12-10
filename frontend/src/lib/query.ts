export const queryKeys = {
  dashboard: ["dashboard"] as const,
  tenders: ["tenders"] as const,
  tender: (id: string) => ["tender", id] as const,
  // Real backend query keys
  tenderRecords: ["tenderRecords"] as const,
  tenderRecord: (id: string) => ["tenderRecord", id] as const,
  criteria: (tenderId: string) => ["criteria", tenderId] as const,
  criteriaSummary: (tenderId: string) => ["criteriaSummary", tenderId] as const,
  criterion: (tenderId: string, criterionId: string) => ["criterion", tenderId, criterionId] as const,
  extractionJobs: (tenderId: string) => ["extractionJobs", tenderId] as const,
};
