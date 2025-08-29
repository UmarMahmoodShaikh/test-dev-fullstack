import { PrismaClient, Role } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Starting seeding...')

  // 1. Clear data (order matters due to foreign keys)
  await prisma.analysis.deleteMany()
  await prisma.projectAccess.deleteMany()
  await prisma.project.deleteMany()
  await prisma.user.deleteMany()
  console.log('🧹 Cleared existing data')

  // 2. Seed Users
  const users = await prisma.user.createMany({
    data: [
      { name: 'Umar Super-Admin', role: Role.SUPER_ADMIN },
      { name: 'Umar Admin-User', role: Role.ADMIN },
      { name: 'Umar', role: Role.USER },
      { name: 'Mahmood', role: Role.USER },
      { name: 'Shaikh', role: Role.USER },
    ],
  })
  console.log(`👤 Seeded ${users.count} users`)

  // Fetch inserted users for relations
  const allUsers = await prisma.user.findMany()

  // 3. Seed Projects (owned by different users)
  const projects = await prisma.project.createMany({
    data: [
      { name: 'BackEnd', ownerId: allUsers[0].id },
      { name: 'FrontEnd', ownerId: allUsers[1].id },
      { name: 'Project Manager', ownerId: allUsers[2].id },
      { name: 'Quality Assurance', ownerId: allUsers[3].id },
      { name: 'DevOps', ownerId: allUsers[4].id },
    ],
  })
  console.log(`📂 Seeded ${projects.count} projects`)

  const allProjects = await prisma.project.findMany()

  // 4. Seed ProjectAccess (grant users access to projects)
  const accesses = await prisma.projectAccess.createMany({
    data: [
      { userId: allUsers[0].id, projectId: allProjects[1].id },
      { userId: allUsers[1].id, projectId: allProjects[2].id },
      { userId: allUsers[2].id, projectId: allProjects[3].id },
      { userId: allUsers[3].id, projectId: allProjects[4].id },
      { userId: allUsers[4].id, projectId: allProjects[0].id },
    ],
  })
  console.log(`🔑 Seeded ${accesses.count} project accesses`)

  // 5. Seed Analyses for projects
  const analyses = await prisma.analysis.createMany({
    data: [
      { name: 'Backend Analysis', projectId: allProjects[0].id },
      { name: 'FrontEnd Analysis', projectId: allProjects[1].id },
      { name: 'Project Manager Analysis', projectId: allProjects[2].id },
      { name: 'Quality Assurance Analysis', projectId: allProjects[3].id },
      { name: 'DevOps Analysis', projectId: allProjects[4].id },
    ],
  })
  console.log(`📊 Seeded ${analyses.count} analyses`)

  // Final check
  const finalUsers = await prisma.user.findMany({ include: { projects: true, accesses: true } })
  console.log('✅ Final users with relations:', JSON.stringify(finalUsers, null, 2))

  console.log('🌱 Seeding completed!')
}

main()
  .catch((e) => {
    console.error('❌ Error while seeding:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
