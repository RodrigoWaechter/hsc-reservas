import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';

export function hashSenha(senha: string): Promise<string> {
  return bcrypt.hash(senha, 10);
}

export function conferirSenha(senha: string, hash: string): Promise<boolean> {
  return bcrypt.compare(senha, hash);
}

export function senhaProvisoria(): string {
  return randomBytes(9).toString('base64url');
}
