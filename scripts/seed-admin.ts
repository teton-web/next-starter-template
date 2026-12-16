import bcrypt from "bcryptjs"
import { bootstrapSettings } from "@/lib/db/bootstrap"
import { eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { accounts, featureFlags, locales, users } from "@/lib/db/schema"
import { FLAG_CATALOG, PLATFORM_FLAG_KEYS } from "@/lib/flags/catalog"

async function seedPlatformFeatureFlags() {
  await db
    .insert(featureFlags)
    .values(
      PLATFORM_FLAG_KEYS.map((key) => ({
        key,
        enabled: FLAG_CATALOG[key].defaultEnabled,
        config: {},
      })),
    )
    .onConflictDoNothing({ target: featureFlags.key })
  console.log("Platform feature flag rows present (documentation only; optional flags stay unset).")
}

async function seedDefaultLocale() {
  const existingDefault = await db
    .select({ id: locales.id })
    .from(locales)
    .where(eq(locales.isDefault, true))
    .limit(1)

  if (existingDefault[0]) {
    console.log("Default locale already present")
    return
  }

  const existingEn = await db
    .select({ id: locales.id })
    .from(locales)
    .where(eq(locales.code, "en"))
    .limit(1)

  if (existingEn[0]) {
    await db
      .update(locales)
      .set({ isDefault: true })
      .where(eq(locales.id, existingEn[0].id))
    console.log("Default locale en already present")
    return
  }

  await db.insert(locales).values({
    id: crypto.randomUUID(),
    code: "en",
    name: "English",
    isDefault: true,
  })
  console.log("Created default locale en")
}


async function main() {
  const { email, password, name, mustChangePassword } = bootstrapSettings(process.env)
  const hashedPassword = await bcrypt.hash(password, 10)
  const created = await db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: users.id }).from(users)
      .where(sql`lower(${users.email}) = ${email}`).limit(1)
    if (existing) return false
    const userId = crypto.randomUUID()
    const [inserted] = await tx.insert(users).values({
      id: userId,
      email,
      name,
      emailVerified: true,
      capabilities: ["admin"],
      mustChangePassword,
    }).onConflictDoNothing({ target: users.email }).returning({ id: users.id })
    if (!inserted) return false
    await tx.insert(accounts).values({
      id: crypto.randomUUID(),
      userId,
      issuer: "local:credential",
      accountId: userId,
      providerId: "credential",
      password: hashedPassword,
    })
    return true
  })
  console.log(created ? "Created bootstrap admin." : "Account already exists. No account changes made.")
  await seedDefaultLocale()
  await seedPlatformFeatureFlags()
}

main().catch((error) => {
  console.error(error instanceof Error && /^(Set SEED_ADMIN|First-login|DATABASE_URL is required)/.test(error.message)
    ? error.message : "Seeding failed. Check the selected database and applied migrations.")
  process.exitCode = 1
})
