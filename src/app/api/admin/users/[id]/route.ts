import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/server/auth/current';
import { updateUser } from '@/server/auth/users';
import { HttpError, readJson, route } from '@/server/http';

const patchBody = z
  .object({
    disabled: z.boolean().optional(),
    role: z.enum(['admin', 'staff']).optional(),
    pin: z.string().max(16).optional(),
    displayName: z.string().max(60).optional(),
    unlock: z.boolean().optional(),
  })
  .strict();

/** Disable / enable, change role, reset PIN, rename, unlock. */
export const PATCH = route<RouteContext<'/api/admin/users/[id]'>>(async (req, ctx) => {
  const admin = await requireUser('admin');
  const parsed = patchBody.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, 'Nothing to change.', 'invalid');
  const { id } = await ctx.params;
  return NextResponse.json({ user: await updateUser(admin.id, id, parsed.data) });
});
