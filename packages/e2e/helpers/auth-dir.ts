// A parallel night shard keeps its sessions in its own directory (E2E_AUTH_DIR_NAME, set by the stack runner).
export const AUTH_DIR_NAME = process.env.E2E_AUTH_DIR_NAME ?? '.auth';
