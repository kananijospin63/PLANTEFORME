// ============================================================
// scripts/seed-admin.js — Crée/met à jour un compte admin en base
// ============================================================
// Usage :
//   npm run db:seed:admin -- <email> <mot-de-passe> [nom] [role]
//
// Le mot de passe est haché (scrypt + sel) avant stockage.
// Ne jamais committer de vrai mot de passe dans ce dépôt.
// ============================================================

const fs = require('node:fs')
const path = require('node:path')
const { randomBytes, scrypt } = require('node:crypto')
const { promisify } = require('node:util')

const scryptAsync = promisify(scrypt)

// Chargement minimal de .env.local (aucune dépendance supplémentaire).
const envPath = path.join(process.cwd(), '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!match || process.env[match[1]] !== undefined) continue
    let value = match[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    process.env[match[1]] = value
  }
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const derived = await scryptAsync(password, salt, 64)
  return `scrypt:${salt}:${derived.toString('hex')}`
}

async function main() {
  const email = (process.argv[2] || '').trim().toLowerCase()
  const password = process.argv[3] || ''
  const name = process.argv[4] || 'Administrateur'
  const role = process.argv[5] === 'FORMATEUR' ? 'FORMATEUR' : 'ADMIN'

  if (!email || !password) {
    console.error(
      'Usage : npm run db:seed:admin -- <email> <mot-de-passe> [nom] [role]'
    )
    process.exit(1)
  }

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL est absente — créez .env.local ou définissez la variable.')
    process.exit(1)
  }

  const { PrismaClient } = require('@prisma/client')
  const prisma = new PrismaClient()

  try {
    const existing = await prisma.admin.findUnique({ where: { email } })
    const passwordHash = await hashPassword(password)

    await prisma.admin.upsert({
      where: { email },
      update: {
        passwordHash,
        name,
        role,
        poste:
          role === 'ADMIN'
            ? 'Administrateur CLUB AI ULBu'
            : 'Formateur IA',
        actif: true,
      },
      create: {
        email,
        passwordHash,
        name,
        role,
        poste:
          role === 'ADMIN'
            ? 'Administrateur CLUB AI ULBu'
            : 'Formateur IA',
        actif: true,
      },
    })

    console.log(
      `${existing ? 'Administrateur mis à jour' : 'Administrateur créé'} : ${email}`
    )
    console.log('Mot de passe haché avec scrypt — jamais stocké en clair.')
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error) => {
  console.error('Échec du seed admin :', error)
  process.exit(1)
})
