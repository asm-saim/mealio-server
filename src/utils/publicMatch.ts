// Packages customers are allowed to see and book
export const PUBLIC_PACKAGE_MATCH = {
  isDeleted: false,
  visibility: "published",
  ownerSuspended: { $ne: true },
} as const;