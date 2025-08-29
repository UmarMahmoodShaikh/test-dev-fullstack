import { PrismaClient, User, Project, Analysis } from '@prisma/client'
const prisma = new PrismaClient()

export async function canAccessProject(user: User, projectId: number): Promise<boolean> {
  if (user.role === 'superadmin') return true
  const project = await prisma.project.findUnique({ where: { id: projectId } })
  if (!project) return false
  return project.ownerId === user.id || user.role === 'admin'
}

export async function canCreateAnalysis(user: User, projectId: number): Promise<boolean> {
  return canAccessProject(user, projectId)
}

export async function canAccessAnalysis(user: User, analysisId: number): Promise<boolean> {
  if (user.role === 'superadmin') return true
  const analysis = await prisma.analysis.findUnique({ where: { id: analysisId } })
  if (!analysis) return false
  return canAccessProject(user, analysis.projectId)
}
