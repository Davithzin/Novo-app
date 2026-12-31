import type { Request, Response, NextFunction } from 'express';
import { verifySessionToken, type SessionUser } from '../lib/session.ts';

export interface AuthRequest extends Request {
  user?: SessionUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Não autorizado: sessão ausente.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Não autorizado: sessão vazia.' });
    return;
  }

  const sessionUser = verifySessionToken(token);
  if (!sessionUser) {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Entre novamente.' });
    return;
  }

  req.user = sessionUser;
  next();
};
