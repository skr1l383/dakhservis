import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
// --demo (npm run demo, npm run seed:demo): окрема база data/demo/, справжня data/ не зачіпається
const demo = process.argv.includes('--demo')
const dataDir = process.env.DATA_DIR ?? path.join(root, 'data', ...(demo ? ['demo'] : []))

export const config = {
  port: Number(process.env.PORT ?? 3000),
  demo,
  dataDir,
  dbFile: path.join(dataDir, 'dakhservis.db'),
  uploadsDir: path.join(dataDir, 'uploads'),
  publicDir: path.join(root, 'public'),
  // «Сьогодні», робочі дні і 30 днів наперед рахуються за київським часом, а не за часом сервера
  timeZone: 'Europe/Kyiv',
}
