import { prisma } from '../prisma'
import type { MiddlewareHandler } from 'hono'


export const authMiddleware: MiddlewareHandler = async (c, next) => {

  const userId = c.req.header('x-user-id')
  if (!userId) {
    return c.json({ error: 'Some Headers are Missing' }, 401)
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: Number(userId) } })

    if (!user) {
      return c.json({ error: 'User not found' }, 401)
    }

    c.set('user', user)
    await next()
  } catch (error) {
    return c.json({ error: 'Database error' }, 500)
  }
}