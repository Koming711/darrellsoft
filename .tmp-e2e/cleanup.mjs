import { PrismaClient } from '@prisma/client'
const db = new PrismaClient()

const calons = await db.calonPembeli.findMany({
  where: { OR: [{ username: { startsWith: 'e2ereg332' } }, { username: 'e2ewa173' }] },
  select: { id: true, username: true },
})
console.log('test calons:', calons.map(c => c.username).join(', '))
const ids = calons.map(c => c.id)

if (ids.length) {
  for (const t of ['paper', 'printingCost', 'finishing', 'customer', 'kategori']) {
    const r = await db[t].deleteMany({ where: { userId: { in: ids } } })
    console.log(t, 'deleted:', r.count)
  }
  const notifs = await db.notification.findMany({ where: { body: { contains: 'e2ereg332' } }, select: { id: true } })
  if (notifs.length) {
    const d = await db.notificationDelivery.deleteMany({ where: { notificationId: { in: notifs.map(n => n.id) } } })
    console.log('deliveries deleted:', d.count)
    const n = await db.notification.deleteMany({ where: { id: { in: notifs.map(x => x.id) } } })
    console.log('notifications deleted:', n.count)
  }
  const notifs2 = await db.notification.findMany({ where: { body: { contains: 'e2ewa173' } }, select: { id: true } })
  if (notifs2.length) {
    await db.notificationDelivery.deleteMany({ where: { notificationId: { in: notifs2.map(n => n.id) } } })
    const n2 = await db.notification.deleteMany({ where: { id: { in: notifs2.map(x => x.id) } } })
    console.log('e2ewa notifications deleted:', n2.count)
  }
  const c = await db.calonPembeli.deleteMany({ where: { id: { in: ids } } })
  console.log('calonPembeli deleted:', c.count)
  const s = await db.setting.deleteMany({ where: { key: { startsWith: 'session_e2ereg332' } } })
  console.log('session settings deleted:', s.count)
}

const f = await db.pengguna.deleteMany({ where: { id: { in: ['e2e-owner-173', 'e2e-manager-173'] } } })
console.log('fake roles deleted:', f.count)

const p = await db.pushDevice.updateMany({ where: { userId: { in: ['user-admin', 'user-superadmin'] }, endpoint: { contains: 'preprod' } }, data: { isActive: false } })
console.log('test push devices deactivated:', p.count)

await db.$disconnect()
