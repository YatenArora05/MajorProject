export const queryKeys = {
  dashboard: ["dashboard"] as const,
  tenders: ["tenders"] as const,
  tender: (id: string) => ["tender", id] as const,
};
