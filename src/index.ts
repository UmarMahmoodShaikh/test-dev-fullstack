import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { prisma } from './prisma'
import { Role } from '@prisma/client'
import { authMiddleware } from './middleware/auth'
import { errorHandler } from './middleware/errorHandler'

const app = new Hono()

app.use('*', errorHandler)

app.use(async (c, next) => {
  console.log(`[${c.req.method}] ${c.req.url}`)
  await next()
})

app.use('/projects', authMiddleware)
app.use('/projects/*', authMiddleware)
app.use('/analyses/*', authMiddleware)

function validateId(id: string | undefined, fieldName: string): number {
  if (!id) {
    throw new Error(`${fieldName} is required`)
  }

  const numId = Number(id)
  if (isNaN(numId) || numId <= 0 || !Number.isInteger(numId)) {
    throw new Error(`${fieldName} must be a valid positive integer`)
  }

  return numId
}

// Helper function to validate request body
function validateRequestBody(data: any, requiredFields: string[]) {
  if (!data || typeof data !== 'object') {
    throw new Error('Request body must be a valid JSON object')
  }

  for (const field of requiredFields) {
    if (!data[field]) {
      throw new Error(`${field} is required`)
    }
  }
}

async function getAccessibleProjects(user: any) {
  if (!user || !user.id) {
    throw new Error('Invalid user object')
  }

  try {
    if (user.role === Role.SUPER_ADMIN) return await prisma.project.findMany()
    if (user.role === Role.ADMIN) {
      return await prisma.project.findMany({
        where: {
          OR: [
            { ownerId: user.id },
            { accesses: { some: { userId: user.id } } },
          ],
        },
      })
    }
    return await prisma.project.findMany({ where: { accesses: { some: { userId: user.id } } } })
  } catch (error: any) {
    console.error('Database error in getAccessibleProjects:', error)
    throw new Error('Failed to fetch projects from database')
  }
}

async function canAccessProject(user: any, projectId: number) {
  if (!user || !user.id) {
    throw new Error('Invalid user object')
  }

  try {
    if (user.role === Role.SUPER_ADMIN) return true
    if (user.role === Role.ADMIN) {
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        include: { accesses: true },
      })
      return project?.ownerId === user.id || project?.accesses.some(a => a.userId === user.id)
    }
    const access = await prisma.projectAccess.findFirst({ where: { projectId, userId: user.id } })
    return !!access
  } catch (error: any) {
    console.error('Database error in canAccessProject:', error)
    throw new Error('Failed to check project access')
  }
}

async function canCreateAnalysis(user: any, projectId: number) {
  if (!user || !user.id) {
    throw new Error('Invalid user object')
  }

  try {
    if (user.role === Role.SUPER_ADMIN) return true
    if (user.role === Role.ADMIN) {
      const project = await prisma.project.findUnique({ where: { id: projectId } })
      return project?.ownerId === user.id
    }
    return false
  } catch (error: any) {
    console.error('Database error in canCreateAnalysis:', error)
    throw new Error('Failed to check analysis creation permission')
  }
}

async function canAccessAnalysis(user: any, analysisId: number) {
  if (!user || !user.id) {
    throw new Error('Invalid user object')
  }

  try {
    const analysis = await prisma.analysis.findUnique({
      where: { id: analysisId },
      include: { project: { include: { accesses: true } } },
    })
    if (!analysis) return false
    const project = analysis.project
    if (user.role === Role.SUPER_ADMIN) return true
    if (user.role === Role.ADMIN) return project.ownerId === user.id || project.accesses.some(a => a.userId === user.id)
    return project.accesses.some(a => a.userId === user.id)
  } catch (error: any) {
    console.error('Database error in canAccessAnalysis:', error)
    throw new Error('Failed to check analysis access')
  }
}

app.get('/ping', (c) => {
  console.log('Ping route hit!')
  return c.text('pong')
})

app.get('/projects', async (c) => {
  console.log('Projects route hit!')
  const user = c.get('user')
  if (!user) {
    throw new Error('User not authenticated')
  }

  const projects = await getAccessibleProjects(user)
  return c.json(projects)
})

app.get('/projects/:id', async (c) => {
  const user = c.get('user')
  if (!user) {
    throw new Error('User not authenticated')
  }

  const projectId = validateId(c.req.param('id'), 'Project ID')

  if (!(await canAccessProject(user, projectId))) {
    throw new Error('You are not allowed to view this project')
  }

  const project = await prisma.project.findUnique({ where: { id: projectId } })
  if (!project) {
    throw new Error('Project not found')
  }

  return c.json(project)
})

app.post('/projects', async (c) => {
  const user = c.get('user')
  if (!user) {
    throw new Error('User not authenticated')
  }

  const data = await c.req.json().catch(() => {
    throw new Error('Invalid JSON in request body')
  })

  validateRequestBody(data, ['name'])

  if (typeof data.name !== 'string' || data.name.trim().length === 0) {
    throw new Error('Project name must be a non-empty string')
  }

  // Validate accessUserIds if provided
  if (data.accessUserIds && !Array.isArray(data.accessUserIds)) {
    throw new Error('accessUserIds must be an array')
  }

  if (data.accessUserIds) {
    for (const uid of data.accessUserIds) {
      if (!Number.isInteger(uid) || uid <= 0) {
        throw new Error('All user IDs in accessUserIds must be positive integers')
      }
    }
  }

  try {
    const project = await prisma.project.create({
      data: {
        name: data.name.trim(),
        ownerId: user.id,
        accesses: { create: (data.accessUserIds || []).map((uid: number) => ({ userId: uid })) },
      },
    })
    return c.json(project, 201)
  } catch (error: any) {
    if (error.code === 'P2002') {
      throw new Error('Project name already exists')
    }
    if (error.code === 'P2003') {
      throw new Error('One or more user IDs in accessUserIds do not exist')
    }
    throw new Error('Failed to create project')
  }
})

app.get('/projects/:projectId/analyses', async (c) => {
  const user = c.get('user')
  if (!user) {
    throw new Error('User not authenticated')
  }

  const projectId = validateId(c.req.param('projectId'), 'Project ID')

  if (!(await canAccessProject(user, projectId))) {
    throw new Error('You are not allowed to view this project')
  }

  try {
    const analyses = await prisma.analysis.findMany({ where: { projectId } })
    return c.json(analyses)
  } catch (error: any) {
    console.error('Database error fetching analyses:', error)
    throw new Error('Failed to fetch analyses')
  }
})

app.post('/projects/:projectId/analyses', async (c) => {
  const user = c.get('user')
  if (!user) {
    throw new Error('User not authenticated')
  }

  const projectId = validateId(c.req.param('projectId'), 'Project ID')

  if (!(await canCreateAnalysis(user, projectId))) {
    throw new Error('You are not allowed to create analyses for this project')
  }

  const data = await c.req.json().catch(() => {
    throw new Error('Invalid JSON in request body')
  })

  validateRequestBody(data, ['name'])

  if (typeof data.name !== 'string' || data.name.trim().length === 0) {
    throw new Error('Analysis name must be a non-empty string')
  }

  const analysis = await prisma.analysis.create({
    data: {
      name: data.name.trim(),
      projectId
    }
  })
  return c.json(analysis, 201)
})

app.get('/analyses/:id', async (c) => {
  const user = c.get('user')
  if (!user) {
    throw new Error('User not authenticated')
  }

  const analysisId = validateId(c.req.param('id'), 'Analysis ID')

  if (!(await canAccessAnalysis(user, analysisId))) {
    throw new Error('You are not allowed to view this analysis')
  }

  const analysis = await prisma.analysis.findUnique({ where: { id: analysisId } })
  if (!analysis) {
    throw new Error('Analysis not found')
  }

  return c.json(analysis)
})

app.get('/projects/:projectId/analyses/:analysisId', async (c) => {
  const user = c.get('user')
  if (!user) {
    throw new Error('User not authenticated')
  }

  const projectId = validateId(c.req.param('projectId'), 'Project ID')
  const analysisId = validateId(c.req.param('analysisId'), 'Analysis ID')

  if (!(await canAccessProject(user, projectId))) {
    throw new Error('You are not allowed to view this project')
  }

  const analysis = await prisma.analysis.findUnique({ where: { id: analysisId } })
  if (!analysis) {
    throw new Error('Analysis not found')
  }

  if (analysis.projectId !== projectId) {
    throw new Error('Analysis does not belong to this project')
  }

  return c.json(analysis)
})

console.log('Registered routes:')
const PORT = 3000

serve({
  fetch: app.fetch,
  port: PORT,
})

console.log(`Server running at http://localhost:${PORT}`)