// Escapes user input before it goes into a MongoDB $regex
export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");