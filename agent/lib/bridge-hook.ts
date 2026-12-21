/** The hook token a waiting local tool call listens on for one operation. Kept free of imports so workflow bodies can use it. */
export const operationHookToken = (operationId: string) => `clara-bridge:${operationId}`;
